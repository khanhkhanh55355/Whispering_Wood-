import { Prisma, type User } from '@prisma/client';
import { prisma } from '../lib/prisma';
import { AppError } from '../lib/errors';
import { env } from '../config/env';
import { normalizeSepay } from '../integrations/sepay.adapter';
import { sendEmail } from '../integrations/resend.adapter';
import { logger } from '../lib/logger';
import type { SepayPayload } from '../validators/orders.schema';
import { lockOrder, publicOrder, releasePendingBenefits } from './orders.service';
import { releaseInventory } from './inventory.service';
import { adjustPointsForRefund } from './loyalty.service';

export async function paymentJournal(page: number, limit: number) {
  const [data, total] = await prisma.$transaction([
    prisma.paymentTransaction.findMany({
      include: { order: { select: { orderCode: true } } },
      orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
      skip: (page - 1) * limit,
      take: limit,
    }),
    prisma.paymentTransaction.count(),
  ]);
  return { data, meta: { page, limit, total } };
}
export async function refundJournal(page: number, limit: number) {
  const [data, total] = await prisma.$transaction([
    prisma.refundRecord.findMany({
      include: { order: { select: { orderCode: true } } },
      orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
      skip: (page - 1) * limit,
      take: limit,
    }),
    prisma.refundRecord.count(),
  ]);
  return { data, meta: { page, limit, total } };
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
export async function handleSepay(payload: SepayPayload) {
  const payment = normalizeSepay(payload);
  const paidOrder = await prisma.$transaction(async (tx) => {
    await paymentLock(tx, payment.sepayTxId);
    if (
      (await tx.paymentTransaction.findUnique({ where: { sepayTxId: payment.sepayTxId } })) ||
      (await tx.unmatchedPayment.findUnique({ where: { sepayTxId: payment.sepayTxId } }))
    )
      return null;
    if (payload.transferType === 'out') return null;
    const codes = [
      ...new Set([
        ...(payload.content.toUpperCase().match(/\bWW[A-Z0-9]+\b/g) ?? []),
        ...(payload.code?.toUpperCase().startsWith('WW') ? [payload.code.toUpperCase()] : []),
      ]),
    ];
    const orders = await tx.order.findMany({
      where: { orderCode: { in: codes } },
      select: { id: true },
    });
    const order = orders.length === 1 ? await lockOrder(tx, orders[0]!.id) : null;
    const valid =
      payload.accountNumber === env.SEPAY_ACCOUNT_NUMBER &&
      payload.gateway.toLowerCase() === env.SEPAY_BANK_CODE.toLowerCase() &&
      order &&
      ['PENDING_PAYMENT', 'PENDING_RECONCILE'].includes(order.status) &&
      (order.status === 'PENDING_RECONCILE' || order.expiresAt > new Date()) &&
      payment.amount >= order.finalAmount;
    if (!valid || !order) {
      await tx.unmatchedPayment.create({
        data: {
          sepayTxId: payment.sepayTxId,
          amount: payment.amount,
          content: payment.content,
          rawPayload: payload as Prisma.InputJsonObject,
          receivedAt: payment.paidAt,
        },
      });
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
  });
  if (paidOrder?.customerEmail) {
    try {
      await sendEmail('ORDER_PAID', paidOrder.customerEmail, {
        orderCode: paidOrder.orderCode,
        finalAmount: paidOrder.finalAmount,
        actualPaid: payment.amount,
        items: paidOrder.items
          .map((i) => `${i.productTitle} — ${i.variantName}: ${i.quantity} × ${i.unitPrice} VNĐ`)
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
  unmatchedPaymentId: string,
  orderCode: string,
  reason: string,
) {
  const order = await prisma.$transaction(async (tx) => {
    const found = await tx.unmatchedPayment.findUnique({ where: { id: unmatchedPaymentId } });
    if (!found) throw new AppError(404, 'PAYMENT_NOT_FOUND', 'Không tìm thấy giao dịch.');
    await paymentLock(tx, found.sepayTxId);
    const payment = await tx.unmatchedPayment.findUniqueOrThrow({ where: { id: found.id } });
    if (payment.status !== 'UNMATCHED')
      throw new AppError(409, 'PAYMENT_ALREADY_RESOLVED', 'Giao dịch đã được xử lý.');
    const target = await tx.order.findUnique({ where: { orderCode }, select: { id: true } });
    if (!target) throw new AppError(404, 'ORDER_LOOKUP_NOT_FOUND', 'Không tìm thấy đơn.');
    const current = await lockOrder(tx, target.id);
    if (
      !['PENDING_PAYMENT', 'PENDING_RECONCILE'].includes(current.status) ||
      (current.status === 'PENDING_PAYMENT' && current.expiresAt <= new Date()) ||
      payment.amount < current.finalAmount
    )
      throw new AppError(400, 'PAYMENT_CANNOT_MATCH', 'Đơn không còn khả năng nhận giao dịch này.');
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
    const updated = await tx.order.update({
      where: { id: current.id },
      data: { status: 'PAID', paymentStatus: 'PAID', paidAt: payment.receivedAt },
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
        afterJson: { sepayTxId: payment.sepayTxId },
      },
    });
    return { order: updated, actualPaid: payment.amount };
  });
  if (order.order.customerEmail) {
    try {
      await sendEmail('ORDER_PAID', order.order.customerEmail, {
        orderCode: order.order.orderCode,
        finalAmount: order.order.finalAmount,
        actualPaid: order.actualPaid,
        items: order.order.items
          .map((i) => `${i.productTitle} — ${i.variantName}: ${i.quantity} × ${i.unitPrice} VNĐ`)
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
      },
    });
    await tx.auditLog.create({
      data: {
        actorId: actor.id,
        actorRole: actor.role,
        action: 'REFUND_CREATE',
        entityType: 'Order',
        entityId: orderId,
        reason,
        afterJson: { amount, refundReferenceId, pointsRevoked },
      },
    });
    return record;
  });
}
