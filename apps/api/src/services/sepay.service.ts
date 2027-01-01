import { updateReviewRating } from './catalog.service';
import { Prisma, type User } from '@prisma/client';
import { prisma } from '../lib/prisma';
import { AppError } from '../lib/errors';
import { env } from '../config/env';
import { normalizeSepay } from '../integrations/sepay.adapter';
import { sendEmail } from '../integrations/resend.adapter';
import { logger } from '../lib/logger';
import type { SepayPayload } from '../validators/orders.schema';
import { lockOrder, publicOrder, releasePendingBenefits } from './orders.service';
import { releaseInventory, reserveInventory } from './inventory.service';
import { adjustPointsForRefund } from './loyalty.service';

const OFFSET_VN_MS = 7 * 3600_000;
function dateBoundsVn(from?: string, to?: string): Prisma.DateTimeFilter | undefined {
  if (!from && !to) return undefined;
  const filter: Prisma.DateTimeFilter = {};
  if (from) {
    const [y, m, d] = from.split('-').map(Number);
    filter.gte = new Date(Date.UTC(y!, m! - 1, d!) - OFFSET_VN_MS);
  }
  if (to) {
    const [y, m, d] = to.split('-').map(Number);
    filter.lt = new Date(Date.UTC(y!, m! - 1, d! + 1) - OFFSET_VN_MS);
  }
  return filter;
}

export async function paymentJournal(query: {
  page: number;
  limit: number;
  q?: string;
  from?: string;
  to?: string;
}) {
  const paidAt = dateBoundsVn(query.from, query.to);
  const term = query.q?.trim();
  const where: Prisma.PaymentTransactionWhereInput = {
    ...(paidAt ? { paidAt } : {}),
    ...(term
      ? {
          OR: [
            { sepayTxId: { contains: term, mode: 'insensitive' } },
            { content: { contains: term, mode: 'insensitive' } },
            { order: { orderCode: { contains: term, mode: 'insensitive' } } },
          ],
        }
      : {}),
  };
  const [data, total] = await prisma.$transaction([
    prisma.paymentTransaction.findMany({
      where,
      include: { order: { select: { orderCode: true } } },
      orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
      skip: (query.page - 1) * query.limit,
      take: query.limit,
    }),
    prisma.paymentTransaction.count({ where }),
  ]);
  return { data, meta: { page: query.page, limit: query.limit, total } };
}
export async function refundJournal(query: {
  page: number;
  limit: number;
  q?: string;
  from?: string;
  to?: string;
}) {
  const createdAt = dateBoundsVn(query.from, query.to);
  const term = query.q?.trim();
  const where: Prisma.RefundRecordWhereInput = {
    ...(createdAt ? { createdAt } : {}),
    ...(term
      ? {
          OR: [
            { refundReferenceId: { contains: term, mode: 'insensitive' } },
            { reason: { contains: term, mode: 'insensitive' } },
            { order: { orderCode: { contains: term, mode: 'insensitive' } } },
          ],
        }
      : {}),
  };
  const [data, total] = await prisma.$transaction([
    prisma.refundRecord.findMany({
      where,
      include: { order: { select: { orderCode: true } } },
      orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
      skip: (query.page - 1) * query.limit,
      take: query.limit,
    }),
    prisma.refundRecord.count({ where }),
  ]);
  return { data, meta: { page: query.page, limit: query.limit, total } };
}
export async function orderFinance(id: string) {
  return prisma.$transaction(
    async (tx) => {
      const order = await tx.order.findUnique({ where: { id }, select: { id: true } });
      if (!order) throw new AppError(404, 'ORDER_LOOKUP_NOT_FOUND', 'Không tìm thấy đơn hàng.');
      const paid = await tx.paymentTransaction.aggregate({
        where: { orderId: id },
        _sum: { amount: true },
      });
      const refunded = await tx.refundRecord.aggregate({
        where: { orderId: id },
        _sum: { amount: true },
      });
      const returned = await tx.pointTransaction.aggregate({
        where: { orderId: id, type: 'REDEEM_ORDER', points: { gt: 0 } },
        _sum: { points: true },
      });
      const actualPaid = paid._sum.amount ?? 0;
      const totalRefunded = refunded._sum.amount ?? 0;
      return {
        actualPaid,
        totalRefunded,
        refundableAmount: Math.max(0, actualPaid - totalRefunded),
        returnedPoints: returned._sum.points ?? 0,
      };
    },
    { isolationLevel: 'RepeatableRead' },
  );
}
async function paymentLock(tx: Prisma.TransactionClient, sepayTxId: string) {
  await tx.$queryRaw`SELECT pg_advisory_xact_lock(hashtextextended(${`sepay:${sepayTxId}`}, 0))::text`;
}
let lastUnmatchedAlertAt: number | undefined;
async function alertUnmatchedAdmins() {
  const admins = await prisma.user.findMany({
    where: { role: 'ADMIN', isDeleted: false, isSuspended: false, deletionScheduledAt: null },
    select: { email: true },
  });
  const now = Date.now();
  if (
    !admins.length ||
    (lastUnmatchedAlertAt !== undefined && now - lastUnmatchedAlertAt < 15 * 60000)
  )
    return;
  lastUnmatchedAlertAt = now;
  const sent = await Promise.allSettled(
    admins.map((admin) =>
      sendEmail('SECURITY_ALERT', admin.email, {
        title: 'Cảnh báo đối soát SEPay',
        event: 'Có giao dịch SEPay chưa khớp cần đối soát thủ công.',
        actionHint: 'Vui lòng mở mục Đối soát trên Admin ERP để kiểm tra giao dịch.',
      }),
    ),
  );
  if (sent.some((result) => result.status === 'rejected'))
    logger.error('sepay_unmatched_alert_failed');
}
function correctDestination(raw: unknown) {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return false;
  const payload = raw as Record<string, unknown>;
  return (
    payload.accountNumber === env.SEPAY_ACCOUNT_NUMBER &&
    typeof payload.gateway === 'string' &&
    payload.gateway.toLowerCase() === env.SEPAY_BANK_CODE.toLowerCase()
  );
}
async function restoreExpiredBenefits(
  tx: Prisma.TransactionClient,
  order: Awaited<ReturnType<typeof lockOrder>>,
  actor: User,
) {
  if (order.userId) {
    await tx.$queryRaw`SELECT id FROM "User" WHERE id = ${order.userId}::uuid FOR UPDATE`;
    const redeemed = await tx.pointTransaction.aggregate({
      where: { userId: order.userId, orderId: order.id, type: 'REDEEM_ORDER' },
      _sum: { points: true },
    });
    const needed = Math.max(0, order.pointsUsed + (redeemed._sum.points ?? 0));
    if (needed) {
      const changed = await tx.user.updateMany({
        where: { id: order.userId, isDeleted: false, availablePoints: { gte: needed } },
        data: { availablePoints: { decrement: needed } },
      });
      if (!changed.count)
        throw new AppError(
          409,
          'INSUFFICIENT_POINTS_FOR_REMATCH',
          'Không đủ điểm để khôi phục ưu đãi của đơn.',
        );
      await tx.pointTransaction.create({
        data: {
          userId: order.userId,
          orderId: order.id,
          type: 'REDEEM_ORDER',
          points: -needed,
          note: 'EXPIRED_REMATCH_REDEEM',
        },
      });
    }
  }
  const demand = new Map<string, number>();
  for (const item of order.items.filter((item) => item.stockModeAtBuy === 'IN_STOCK'))
    demand.set(item.variantId, (demand.get(item.variantId) ?? 0) + item.quantity);
  const ledger = await tx.inventoryLog.groupBy({
    by: ['variantId'],
    where: { referenceId: order.orderCode },
    _sum: { delta: true },
  });
  const needed = [...demand]
    .map(([variantId, quantity]) => ({
      variantId,
      quantity: Math.max(
        0,
        quantity + (ledger.find((row) => row.variantId === variantId)?._sum.delta ?? 0),
      ),
    }))
    .filter((item) => item.quantity > 0);
  try {
    await reserveInventory(tx, needed, order.orderCode, actor.id);
  } catch (error) {
    if (error instanceof AppError && error.code === 'INSUFFICIENT_STOCK')
      throw new AppError(
        409,
        'INSUFFICIENT_STOCK_FOR_REMATCH',
        'Không đủ tồn kho để khôi phục đơn; vui lòng hoàn tiền hoặc thỏa thuận với khách.',
      );
    throw error;
  }
  if (order.voucherId)
    await tx.voucher.update({
      where: { id: order.voucherId },
      data: { usedCount: { increment: 1 } },
    });
}
export async function handleSepay(payload: SepayPayload) {
  const payment = normalizeSepay(payload);
  let unmatchedCreated = false;
  const paidOrder = await prisma.$transaction(
    async (tx) => {
      await paymentLock(tx, payment.sepayTxId);
      if (
        (await tx.paymentTransaction.findUnique({ where: { sepayTxId: payment.sepayTxId } })) ||
        (await tx.unmatchedPayment.findUnique({ where: { sepayTxId: payment.sepayTxId } }))
      )
        return null;
      if (payload.transferType === 'out') return null;
      const codes = [
        ...new Set([
          ...(payload.content.toUpperCase().match(/\bWW\d{13}[A-F0-9]{8}\b/g) ?? []),
          ...(payload.code?.toUpperCase().match(/\bWW\d{13}[A-F0-9]{8}\b/g) ?? []),
        ]),
      ];
      const orders = await tx.order.findMany({
        where: { orderCode: { in: codes } },
        select: { id: true },
      });
      const order = orders.length === 1 ? await lockOrder(tx, orders[0]!.id) : null;
      const valid =
        correctDestination(payload) &&
        order &&
        ['PENDING_PAYMENT', 'PENDING_RECONCILE'].includes(order.status) &&
        (order.status === 'PENDING_RECONCILE' ||
          order.expiresAt.getTime() + 120_000 > Date.now()) &&
        payment.amount >= order.finalAmount;
      if (!valid || !order) {
        await tx.unmatchedPayment.create({
          data: {
            sepayTxId: payment.sepayTxId,
            amount: payment.amount,
            content: payment.content,
            rawPayload: payload as Prisma.InputJsonObject,
            receivedAt: payment.paidAt,
            status: correctDestination(payload) ? 'UNMATCHED' : 'IGNORED',
            note: correctDestination(payload)
              ? null
              : 'Sai accountNumber hoặc gateway nhận tiền; không được khớp đơn.',
          },
        });
        unmatchedCreated = correctDestination(payload);
        if (!unmatchedCreated) logger.error('sepay_destination_warning');
        return null;
      }
      await tx.paymentTransaction.create({
        data: { ...payment, orderId: order.id, rawPayload: payload as Prisma.InputJsonObject },
      });
      return tx.order.update({
        where: { id: order.id },
        data: { status: 'PAID', paymentStatus: 'PAID', paidAt: payment.paidAt },
        include: { items: true },
      });
    },
    { maxWait: 10000, timeout: 20000 },
  );
  if (unmatchedCreated) {
    try {
      await alertUnmatchedAdmins();
    } catch {
      logger.error('sepay_unmatched_alert_failed');
    }
  }
  if (paidOrder?.customerEmail) {
    try {
      await sendEmail('ORDER_PAID', paidOrder.customerEmail, {
        orderCode: paidOrder.orderCode,
        finalAmount: paidOrder.finalAmount,
        actualPaid: payment.amount,
        items: paidOrder.items
          .map(
            (i) =>
              `${i.productTitle} — ${i.variantName}: ${i.quantity} × ${new Intl.NumberFormat('vi-VN').format(i.unitPrice)} VNĐ`,
          )
          .join('\n'),
        expectedEtaText: paidOrder.expectedEtaText,
        shippingMethod: paidOrder.shippingMethod,
        shippingNote:
          paidOrder.shippingMethod === 'EXPRESS_HCM'
            ? 'Nhắn Fanpage để chốt giờ và phí hỏa tốc.'
            : paidOrder.isFreeShipApplied
              ? 'Được Freeship SPX; shop ứng trước phí vận chuyển.'
              : 'Phí SPX thanh toán trực tiếp cho shipper.',
      });
    } catch {
      logger.error('order_paid_email_failed');
    }
  }
}
export async function listUnmatched(page: number, limit: number) {
  const where = { status: 'UNMATCHED' as const };
  const [data, total] = await prisma.$transaction([
    prisma.unmatchedPayment.findMany({
      where,
      orderBy: { receivedAt: 'desc' },
      skip: (page - 1) * limit,
      take: limit,
    }),
    prisma.unmatchedPayment.count({ where }),
  ]);
  return { data, meta: { page, limit, total } };
}
export async function matchUnmatched(
  actor: User,
  unmatchedPaymentId: string | string[],
  orderCode: string,
  reason: string,
) {
  const order = await prisma.$transaction(
    async (tx) => {
      const ids =
        typeof unmatchedPaymentId === 'string' ? [unmatchedPaymentId] : unmatchedPaymentId;
      if (!ids.length || ids.length > 100 || new Set(ids).size !== ids.length)
        throw new AppError(400, 'VALIDATION_ERROR', 'Danh sách giao dịch không hợp lệ.');
      const found = await tx.unmatchedPayment.findMany({
        where: { id: { in: ids } },
        orderBy: { sepayTxId: 'asc' },
      });
      if (found.length !== ids.length)
        throw new AppError(404, 'PAYMENT_NOT_FOUND', 'Không tìm thấy giao dịch.');
      for (const payment of found) await paymentLock(tx, payment.sepayTxId);
      const payments = await tx.unmatchedPayment.findMany({
        where: { id: { in: ids } },
        orderBy: { receivedAt: 'desc' },
      });
      if (payments.some((payment) => payment.status !== 'UNMATCHED'))
        throw new AppError(409, 'PAYMENT_ALREADY_RESOLVED', 'Giao dịch đã được xử lý.');
      if (payments.some((payment) => !correctDestination(payment.rawPayload)))
        throw new AppError(400, 'PAYMENT_CANNOT_MATCH', 'Sai tài khoản hoặc ngân hàng nhận tiền.');
      const totalAmount = payments.reduce((sum, payment) => sum + payment.amount, 0);
      const receivedAt = payments[0]!.receivedAt;
      const target = await tx.order.findUnique({ where: { orderCode }, select: { id: true } });
      if (!target) throw new AppError(404, 'ORDER_LOOKUP_NOT_FOUND', 'Không tìm thấy đơn.');
      const current = await lockOrder(tx, target.id);
      if (
        !['PENDING_PAYMENT', 'PENDING_RECONCILE', 'CANCELLED_EXPIRED'].includes(current.status) ||
        totalAmount < current.finalAmount
      )
        throw new AppError(
          400,
          'PAYMENT_CANNOT_MATCH',
          'Đơn không còn khả năng nhận giao dịch này.',
        );
      if (current.status === 'CANCELLED_EXPIRED') await restoreExpiredBenefits(tx, current, actor);
      for (const payment of payments) {
        await tx.paymentTransaction.create({
          data: {
            orderId: current.id,
            sepayTxId: payment.sepayTxId,
            amount: payment.amount,
            content: payment.content,
            rawPayload: payment.rawPayload as Prisma.InputJsonValue,
            paidAt: payment.receivedAt,
          },
        });
        await tx.unmatchedPayment.update({
          where: { id: payment.id },
          data: {
            status: 'MATCHED',
            matchedOrderId: current.id,
            resolvedById: actor.id,
            resolvedAt: new Date(),
            note: reason,
          },
        });
      }
      const updated = await tx.order.update({
        where: { id: current.id },
        data: { status: 'PAID', paymentStatus: 'PAID', paidAt: receivedAt },
        include: { items: true },
      });
      await tx.auditLog.create({
        data: {
          actorId: actor.id,
          actorRole: actor.role,
          action: 'SEPAY_MANUAL_MATCH',
          entityType: 'Order',
          entityId: current.id,
          reason,
          beforeJson: { status: current.status },
          afterJson: {
            sepayTxIds: payments.map((payment) => payment.sepayTxId),
            amount: totalAmount,
          },
        },
      });
      return { order: updated, actualPaid: totalAmount };
    },
    { maxWait: 10000, timeout: 20000 },
  );
  if (order.order.customerEmail) {
    try {
      await sendEmail('ORDER_PAID', order.order.customerEmail, {
        orderCode: order.order.orderCode,
        finalAmount: order.order.finalAmount,
        actualPaid: order.actualPaid,
        items: order.order.items
          .map(
            (i) =>
              `${i.productTitle} — ${i.variantName}: ${i.quantity} × ${new Intl.NumberFormat('vi-VN').format(i.unitPrice)} VNĐ`,
          )
          .join('\n'),
        expectedEtaText: order.order.expectedEtaText,
        shippingMethod: order.order.shippingMethod,
        shippingNote:
          order.order.shippingMethod === 'EXPRESS_HCM'
            ? 'Nhắn Fanpage để chốt giờ và phí hỏa tốc.'
            : order.order.isFreeShipApplied
              ? 'Được Freeship SPX; shop ứng trước phí vận chuyển.'
              : 'Phí SPX thanh toán trực tiếp cho shipper.',
      });
    } catch {
      logger.error('order_paid_email_failed');
    }
  }
  return publicOrder(order.order);
}
export async function cancelByAdmin(actor: User, orderId: string, reason: string) {
  return prisma.$transaction(async (tx) => {
    const order = await lockOrder(tx, orderId);
    if (
      !['PENDING_PAYMENT', 'PENDING_RECONCILE', 'PAID', 'CONFIRMED', 'WAITING_RESTOCK'].includes(
        order.status,
      )
    )
      throw new AppError(400, 'ORDER_INVALID_TRANSITION', 'Đơn không thể hủy ở trạng thái này.');
    if (['PENDING_PAYMENT', 'PENDING_RECONCILE'].includes(order.status))
      await releasePendingBenefits(tx, order);
    else await releaseInventory(tx, order.orderCode, 'ADMIN_CANCEL', actor.id);
    const updated = await tx.order.update({
      where: { id: order.id },
      data: { status: 'CANCELLED_BY_ADMIN' },
    });
    await tx.auditLog.create({
      data: {
        actorId: actor.id,
        actorRole: actor.role,
        action: 'ORDER_CANCEL',
        entityType: 'Order',
        entityId: order.id,
        reason,
        beforeJson: { status: order.status },
        afterJson: { status: updated.status },
      },
    });
    return publicOrder(updated);
  });
}
export async function refundOrder(
  actor: User,
  orderId: string,
  amount: number,
  refundReferenceId: string,
  reason: string,
  restoreVoucher = false,
) {
  return prisma.$transaction(async (tx) => {
    // A bank refund reference cannot be recorded against two different orders concurrently.
    await tx.$queryRaw`SELECT pg_advisory_xact_lock(hashtextextended(${`refund:${refundReferenceId}`}, 0))::text`;
    const order = await lockOrder(tx, orderId);
    const prior = await tx.refundRecord.findFirst({ where: { refundReferenceId } });
    if (prior) {
      if (prior.orderId !== orderId || prior.amount !== amount)
        throw new AppError(
          409,
          'REFUND_REFERENCE_CONFLICT',
          'Mã tham chiếu hoàn tiền đã được sử dụng.',
        );
      return prior;
    }
    if (
      ![
        'PAID',
        'CONFIRMED',
        'WAITING_RESTOCK',
        'PACKING',
        'SHIPPING',
        'COMPLETED',
        'CANCELLED_BY_ADMIN',
      ].includes(order.status)
    )
      throw new AppError(400, 'REFUND_NOT_ALLOWED', 'Đơn không thể ghi nhận hoàn tiền.');
    const actualPaid =
      (await tx.paymentTransaction.aggregate({ where: { orderId }, _sum: { amount: true } }))._sum
        .amount ?? 0;
    const refunded =
      (await tx.refundRecord.aggregate({ where: { orderId }, _sum: { amount: true } }))._sum
        .amount ?? 0;
    if (amount > actualPaid - refunded || actualPaid <= 0)
      throw new AppError(400, 'REFUND_AMOUNT_EXCEEDED', 'Số tiền hoàn vượt số tiền còn được hoàn.');
    const cumulative = refunded + amount;
    const pointsRevoked = await adjustPointsForRefund(tx, order, actualPaid, cumulative);
    const record = await tx.refundRecord.create({
      data: { orderId, amount, refundReferenceId, reason, createdById: actor.id, pointsRevoked },
    });
    const full = cumulative === actualPaid;
    const voucherRestored = Boolean(
      full &&
      order.status === 'CANCELLED_BY_ADMIN' &&
      !order.shippedAt &&
      restoreVoucher &&
      order.voucherId &&
      !order.checkoutWarnings.includes('VOUCHER_RESTORED'),
    );
    if (voucherRestored)
      await tx.voucher.updateMany({
        where: { id: order.voucherId!, usedCount: { gt: 0 } },
        data: { usedCount: { decrement: 1 } },
      });
    if (
      full &&
      ['PAID', 'CONFIRMED', 'WAITING_RESTOCK', 'PACKING', 'CANCELLED_BY_ADMIN'].includes(
        order.status,
      )
    )
      await releaseInventory(tx, order.orderCode, 'REFUND_RELEASE', actor.id);
    await tx.order.update({
      where: { id: orderId },
      data: {
        paymentStatus: full ? 'REFUNDED' : 'PARTIALLY_REFUNDED',
        ...(full ? { status: 'REFUNDED' } : {}),
        ...(voucherRestored ? { checkoutWarnings: { push: 'VOUCHER_RESTORED' } } : {}),
      },
    });
    if (full && order.userId) {
      const items = await tx.orderItem.findMany({
        where: { orderId },
        select: { variant: { select: { productId: true } } },
      });
      const productIds = [...new Set(items.map((item) => item.variant.productId))].sort();
      for (const productId of productIds) {
        await tx.$queryRaw`SELECT id FROM "Product" WHERE id = ${productId}::uuid FOR UPDATE`;
        const other = await tx.orderItem.count({
          where: {
            variant: { productId },
            order: {
              id: { not: orderId },
              userId: order.userId,
              status: 'COMPLETED',
              paymentStatus: { not: 'REFUNDED' },
            },
          },
        });
        if (!other) {
          await tx.review.updateMany({
            where: { userId: order.userId, productId },
            data: { isVerified: false, isVisible: false },
          });
          await updateReviewRating(tx, productId);
        }
      }
    }
    await tx.auditLog.create({
      data: {
        actorId: actor.id,
        actorRole: actor.role,
        action: 'REFUND_CREATE',
        entityType: 'Order',
        entityId: orderId,
        reason,
        afterJson: {
          amount,
          refundReferenceId,
          pointsRevoked,
          voucherRestored,
          voucherId: voucherRestored ? order.voucherId : null,
        },
      },
    });
    return record;
  });
}
