import { awardCompletedOrderPoints } from './loyalty-points';
import { randomUUID } from 'node:crypto';
import type { Prisma, User, Order } from '@prisma/client';
import { prisma } from '../lib/prisma';
import { AppError } from '../lib/errors';
import { env } from '../config/env';
import type { BasketInput, CheckoutInput } from '../validators/orders.schema';
import { quoteOrder } from './pricing.service';
import { reserveInventory, releaseInventory } from './inventory.service';
import { saveAddressInTransaction } from './me.service';
import { sepayQrUrl } from '../integrations/sepay.adapter';
import { hashPassword, newAuthToken, hashToken } from '../lib/crypto';
import { canonicalEmail } from '../lib/canonical';
import { sendEmail } from '../integrations/resend.adapter';
import { earnedPoints } from '../lib/money';
import { session } from './auth.service';
import { guestOrderToken, validGuestOrderToken } from '../lib/guest-order-token';
import {
  checkCheckoutAbuse,
  checkoutDigest,
  checkoutIdentities,
  lockCheckoutIdentities,
} from './checkout-security';
import { verifyTurnstile } from '../integrations/turnstile.adapter';

export async function lockOrder(tx: Prisma.TransactionClient, id: string) {
  await tx.$queryRaw`SELECT id FROM "Order" WHERE id = ${id}::uuid FOR UPDATE`;
  const order = await tx.order.findUnique({ where: { id }, include: { items: true } });
  if (!order) throw new AppError(404, 'ORDER_LOOKUP_NOT_FOUND', 'Không tìm thấy đơn hàng.');
  return order;
}
export async function lockedUser(tx: Prisma.TransactionClient, user?: User | null) {
  if (!user) return null;
  await tx.$queryRaw`SELECT id FROM "User" WHERE id = ${user.id}::uuid FOR UPDATE`;
  const current = await tx.user.findUnique({ where: { id: user.id } });
  if (
    !current ||
    current.isDeleted ||
    current.isSuspended ||
    current.deletionScheduledAt ||
    current.tokenVersion !== user.tokenVersion
  )
    throw new AppError(401, 'AUTH_INVALID_CREDENTIALS', 'Phiên đăng nhập đã hết hiệu lực.');
  if (current.role !== 'MEMBER' || current.mustChangePassword)
    throw new AppError(403, 'AUTH_FORBIDDEN', 'Chỉ thành viên được thực hiện thao tác này.');
  return current;
}
export function canAccessOrder(order: Order, user?: User | null, contact?: string, token?: string) {
  if (user) return order.userId === user.id && user.role === 'MEMBER';
  if (
    contact &&
    (order.customerPhone === contact ||
      order.customerEmail?.toLowerCase() === contact.toLowerCase())
  )
    return true;
  if (token) return validGuestOrderToken(order, token);
  return false;
}
export const publicOrder = ({
  checkoutKey: _key,
  checkoutHash: _hash,
  clientIpHash: _ip,
  canonicalEmail: _canonical,
  checkoutWarnings: _warnings,
  ...order
}: Order & { items?: unknown[] }) => ({
  ...order,
  exchangeRate: order.exchangeRate.toString(),
  isTicketWindowOpen: order.completedAt
    ? Date.now() - order.completedAt.getTime() <= 24 * 3600000
    : order.status !== 'COMPLETED',
});
export async function previewOrder(input: BasketInput, user?: User) {
  return prisma.$transaction(async (tx) => {
    const current = user ? await lockedUser(tx, user) : null;
    const settings =
      (await tx.storeSetting.findUnique({ where: { id: 'default' } })) ??
      (await tx.storeSetting.upsert({
        where: { id: 'default' },
        create: {},
        update: {},
      }));
    return quoteOrder(tx, input, current, settings);
  });
}
export async function createOrder(
  input: CheckoutInput,
  user?: User,
  context: {
    ip?: string;
    key?: string;
    turnstileToken?: string;
    turnstileVerified?: boolean;
    guestOrderToken?: string;
  } = {},
) {
  if (context.key && !/^[A-Za-z0-9_-]{16,128}$/.test(context.key))
    throw new AppError(400, 'IDEMPOTENCY_KEY_INVALID', 'Khóa tạo đơn không hợp lệ.');
  let challengeVerified = Boolean(context.turnstileVerified);
  if (!challengeVerified && (!user || !user.emailVerifiedAt || context.turnstileToken)) {
    await verifyTurnstile(context.turnstileToken, context.ip ?? 'unknown', 'checkout');
    challengeVerified = true;
  }
  const digest = checkoutDigest;
  const clientIpHash = context.ip ? digest(`ip:${context.ip}`) : undefined;
  const checkoutKey = context.key
    ? digest(`${user?.id ?? `guest:${input.customerEmail}:${input.customerPhone}`}:${context.key}`)
    : undefined;
  const checkoutHash = digest(JSON.stringify(input));
  return prisma.$transaction(
    async (tx) => {
      if (checkoutKey) await lockCheckoutIdentities(tx, [`key:${checkoutKey}`]);
      const current = await lockedUser(tx, user);
      if (checkoutKey) {
        const prior = await tx.order.findUnique({
          where: { checkoutKey },
          include: { items: true },
        });
        if (prior) {
          if (prior.checkoutHash !== checkoutHash)
            throw new AppError(
              409,
              'IDEMPOTENCY_CONFLICT',
              'Khóa tạo đơn đã dùng cho nội dung khác.',
            );
          return {
            ...publicOrder(prior),
            qrUrl: sepayQrUrl(prior.orderCode, prior.finalAmount),
            guestOrderToken: current ? null : guestOrderToken(prior),
            warnings: prior.checkoutWarnings.filter((warning) => warning !== 'VOUCHER_RESTORED'),
            message: 'Nhân viên CSKH sẽ liên hệ xác nhận đơn hàng trong thời gian sớm nhất.',
          };
        }
      }
      const settings =
        (await tx.storeSetting.findUnique({ where: { id: 'default' } })) ??
        (await tx.storeSetting.upsert({
          where: { id: 'default' },
          create: {},
          update: {},
        }));
      if (settings.isMaintenanceMode)
        throw new AppError(503, 'STORE_PAUSED', 'Cửa hàng đang tạm nghỉ.');
      const address =
        input.addressId && current
          ? await tx.address.findFirst({ where: { id: input.addressId, userId: current.id } })
          : null;
      if (input.addressId && !address)
        throw new AppError(404, 'ADDRESS_NOT_FOUND', 'Địa chỉ không tồn tại.');
      const shipping = address
        ? {
            customerName: address.fullName,
            customerPhone: address.phone,
            province: address.province,
            district: address.district,
            ward: address.ward,
            street: address.street,
          }
        : {
            customerName: input.customerName!,
            customerPhone: input.customerPhone!,
            province: input.province!,
            district: input.district!,
            ward: input.ward!,
            street: input.street!,
          };
      const customerEmail = input.customerEmail ?? current?.email;
      if (!current && !customerEmail)
        throw new AppError(400, 'VALIDATION_ERROR', 'Khách mua nhanh cần email xác nhận.');
      const identities = checkoutIdentities(
        current,
        shipping.customerPhone,
        customerEmail,
        clientIpHash,
      );
      await lockCheckoutIdentities(tx, identities.locks);
      await checkCheckoutAbuse(
        tx,
        identities.where,
        current,
        shipping.customerPhone,
        customerEmail,
        challengeVerified,
        context.guestOrderToken,
      );
      const province = shipping.province
        .normalize('NFD')
        .replace(/\p{Diacritic}/gu, '')
        .toLowerCase()
        .replace(/[^a-z]/g, '');
      if (
        input.shippingMethod === 'EXPRESS_HCM' &&
        !['hcm', 'tphcm', 'hochiminh', 'tphochiminh', 'thanhphohochiminh'].includes(province)
      )
        throw new AppError(
          400,
          'EXPRESS_HCM_OUT_OF_AREA',
          'Hỏa tốc chỉ áp dụng tại TP. Hồ Chí Minh.',
        );
      const quote = await quoteOrder(tx, input, current, settings, true, {
        customerEmail,
        customerPhone: shipping.customerPhone,
      });
      if (
        quote.voucherId &&
        clientIpHash &&
        (await tx.order.count({
          where: {
            clientIpHash,
            voucherId: quote.voucherId,
            status: 'PENDING_PAYMENT',
            expiresAt: { gt: new Date() },
          },
        }))
      )
        throw new AppError(
          429,
          'VOUCHER_PENDING_LIMIT',
          'Mã ưu đãi đang được giữ cho một đơn chờ thanh toán.',
        );
      if (!current && quote.hasOrderItem)
        throw new AppError(
          403,
          'GUEST_ORDER_NOT_ALLOWED',
          'Cần đăng nhập để đặt hàng Order hoặc Pre-order.',
        );
      if (quote.finalAmount <= 0)
        throw new AppError(
          400,
          'MONEY_OUT_OF_RANGE',
          'Đơn hàng phải còn số tiền thanh toán dương.',
        );
      const orderCode = `WW${Date.now()}${randomUUID().replace(/-/g, '').slice(0, 8).toUpperCase()}`;
      await reserveInventory(
        tx,
        quote.items.filter((i) => i.stockModeAtBuy === 'IN_STOCK'),
        orderCode,
        current?.id,
      );
      if (quote.pointsUsed && current) {
        const used = await tx.user.updateMany({
          where: { id: current.id, availablePoints: { gte: quote.pointsUsed } },
          data: { availablePoints: { decrement: quote.pointsUsed } },
        });
        if (!used.count) throw new AppError(400, 'INSUFFICIENT_POINTS', 'Điểm khả dụng không đủ.');
      }
      if (quote.voucherId)
        await tx.voucher.update({
          where: { id: quote.voucherId },
          data: { usedCount: { increment: 1 } },
        });
      if (input.saveAddress) {
        if (!current)
          throw new AppError(401, 'AUTH_INVALID_CREDENTIALS', 'Cần đăng nhập để lưu địa chỉ.');
        await saveAddressInTransaction(tx, current.id, {
          fullName: shipping.customerName,
          phone: shipping.customerPhone,
          province: shipping.province,
          district: shipping.district,
          ward: shipping.ward,
          street: shipping.street,
          replaceAddressId: input.replaceAddressId,
        });
      }
      const { items, warnings, ...totals } = quote;
      const order = await tx.order.create({
        data: {
          orderCode,
          checkoutKey,
          checkoutHash,
          clientIpHash,
          checkoutWarnings: warnings,
          ...shipping,
          customerEmail,
          canonicalEmail: customerEmail ? canonicalEmail(customerEmail) : null,
          customerNote: input.customerNote,
          extraContact: input.extraContact,
          userId: current?.id,
          shippingMethod: input.shippingMethod,
          locale: input.locale,
          ...totals,
          expiresAt: new Date(
            Date.now() + Math.min(20, Math.max(5, settings.reservationMinutes)) * 60000,
          ),
          items: {
            create: items.map(
              ({
                productId: _productId,
                categoryId: _categoryId,
                etaText: _etaText,
                etaDate: _etaDate,
                ...item
              }) => item,
            ),
          },
        },
        include: { items: true },
      });
      if (quote.pointsUsed && current)
        await tx.pointTransaction.create({
          data: {
            userId: current.id,
            orderId: order.id,
            type: 'REDEEM_ORDER',
            points: -quote.pointsUsed,
            note: 'CHECKOUT_REDEEM',
          },
        });
      return {
        ...publicOrder(order),
        qrUrl: sepayQrUrl(order.orderCode, order.finalAmount),
        guestOrderToken: current ? null : guestOrderToken(order),
        warnings,
        message: 'Nhân viên CSKH sẽ liên hệ xác nhận đơn hàng trong thời gian sớm nhất.',
      };
    },
    { timeout: 20000 },
  );
}
export async function getOrder(orderCode: string, user?: User, token?: string) {
  const order = await prisma.order.findUnique({ where: { orderCode }, include: { items: true } });
  if (!order || !canAccessOrder(order, user, undefined, token))
    throw new AppError(
      404,
      'ORDER_LOOKUP_NOT_FOUND',
      'Không tìm thấy đơn khớp thông tin xác nhận.',
    );
  return {
    ...publicOrder(order),
    qrUrl: order.status === 'PENDING_PAYMENT' ? sepayQrUrl(orderCode, order.finalAmount) : null,
    guestOrderToken: !user ? (token ?? null) : null,
  };
}
export async function lookupOrder(orderCode: string, contact: string) {
  const order = await prisma.order.findUnique({ where: { orderCode }, include: { items: true } });
  if (
    !order ||
    !(
      order.customerPhone === contact ||
      order.customerEmail?.toLowerCase() === contact.toLowerCase()
    )
  )
    throw new AppError(
      404,
      'ORDER_LOOKUP_NOT_FOUND',
      'Không tìm thấy đơn khớp thông tin xác nhận.',
    );
  return {
    ...publicOrder(order),
    qrUrl: order.status === 'PENDING_PAYMENT' ? sepayQrUrl(orderCode, order.finalAmount) : null,
    guestOrderToken: guestOrderToken(order),
  };
}
export async function releasePendingBenefits(tx: Prisma.TransactionClient, order: Order) {
  if (order.userId) {
    await tx.$queryRaw`SELECT id FROM "User" WHERE id = ${order.userId}::uuid FOR UPDATE`;
    const redeemed = await tx.pointTransaction.aggregate({
      where: { orderId: order.id, userId: order.userId, type: 'REDEEM_ORDER' },
      _sum: { points: true },
    });
    const outstanding = -(redeemed._sum.points ?? 0);
    if (outstanding > 0) {
      await tx.user.update({
        where: { id: order.userId },
        data: { availablePoints: { increment: outstanding } },
      });
      await tx.pointTransaction.create({
        data: {
          userId: order.userId,
          orderId: order.id,
          type: 'REDEEM_ORDER',
          points: outstanding,
          note: 'UNPAID_ORDER_RELEASE',
        },
      });
    }
  }
  await releaseInventory(tx, order.orderCode, 'ORDER_RELEASE');
  if (order.voucherId)
    await tx.voucher.updateMany({
      where: { id: order.voucherId, usedCount: { gt: 0 } },
      data: { usedCount: { decrement: 1 } },
    });
}
export async function selfCancel(orderCode: string, user?: User, contact?: string, token?: string) {
  return prisma.$transaction(async (tx) => {
    const found = await tx.order.findUnique({ where: { orderCode }, select: { id: true } });
    if (!found) throw new AppError(404, 'ORDER_LOOKUP_NOT_FOUND', 'Không tìm thấy đơn hàng.');
    const order = await lockOrder(tx, found.id);
    if (!canAccessOrder(order, user, contact, token))
      throw new AppError(
        404,
        'ORDER_LOOKUP_NOT_FOUND',
        'Không tìm thấy đơn khớp thông tin xác nhận.',
      );
    if (order.status !== 'PENDING_PAYMENT')
      throw new AppError(400, 'ORDER_CANNOT_SELF_CANCEL', 'Chỉ tự hủy đơn chưa thanh toán.');
    await releasePendingBenefits(tx, order);
    return publicOrder(
      await tx.order.update({ where: { id: order.id }, data: { status: 'CANCELLED_BY_USER' } }),
    );
  });
}

export async function claimGuestOrderAccount(orderCode: string, password: string, token?: string) {
  if (!token)
    throw new AppError(401, 'AUTH_INVALID_CREDENTIALS', 'Phiên xác thực đơn khách không hợp lệ.');
  const passwordHash = await hashPassword(password);
  const verificationToken = newAuthToken();
  const result = await prisma.$transaction(async (tx) => {
    const found = await tx.order.findUnique({ where: { orderCode }, select: { id: true } });
    if (!found) throw new AppError(404, 'ORDER_LOOKUP_NOT_FOUND', 'Không tìm thấy đơn hàng.');
    const order = await lockOrder(tx, found.id);
    if (!canAccessOrder(order, null, undefined, token))
      throw new AppError(
        401,
        'AUTH_INVALID_CREDENTIALS',
        'Phiên xác thực đơn khách không hợp lệ hoặc đã hết hạn.',
      );
    if (order.userId)
      throw new AppError(
        409,
        'ORDER_ALREADY_CLAIMED',
        'Đơn hàng này đã được gắn với tài khoản thành viên.',
      );
    if (!['PAID', 'PARTIALLY_REFUNDED'].includes(order.paymentStatus))
      throw new AppError(
        400,
        'ORDER_NOT_PAID',
        'Chỉ tạo tài khoản nhanh sau khi đơn hàng đã thanh toán.',
      );
    const email = order.customerEmail?.trim().toLowerCase();
    if (!email)
      throw new AppError(400, 'VALIDATION_ERROR', 'Đơn hàng không có email để tạo tài khoản.');
    const existing = await tx.user.findUnique({ where: { email } });
    if (existing)
      throw new AppError(
        409,
        'EMAIL_ALREADY_EXISTS',
        'Email này đã có tài khoản thành viên; vui lòng đăng nhập.',
      );
    const created = await tx.user.create({
      data: {
        email,
        canonicalEmail: canonicalEmail(email),
        passwordHash,
        fullName: order.customerName,
        phone: order.customerPhone,
        preferredLocale: order.locale,
        role: 'MEMBER',
      },
    });
    await tx.authToken.create({
      data: {
        userId: created.id,
        tokenHash: hashToken(verificationToken),
        purpose: 'EMAIL_VERIFY',
        expiresAt: new Date(Date.now() + 24 * 3600_000),
      },
    });
    await tx.address.create({
      data: {
        userId: created.id,
        fullName: order.customerName,
        phone: order.customerPhone,
        province: order.province,
        district: order.district,
        ward: order.ward,
        street: order.street,
        isDefault: true,
      },
    });
    const linked = await tx.order.update({
      where: { id: order.id },
      data: { userId: created.id },
      include: { items: true },
    });
    let userRecord = created;
    let pointsAwarded = 0;
    if (linked.status === 'COMPLETED') {
      const paid =
        (
          await tx.paymentTransaction.aggregate({
            where: { orderId: linked.id },
            _sum: { amount: true },
          })
        )._sum.amount ?? 0;
      const refunded =
        (await tx.refundRecord.aggregate({ where: { orderId: linked.id }, _sum: { amount: true } }))
          ._sum.amount ?? 0;
      const award = await awardCompletedOrderPoints(tx, {
        userId: created.id,
        orderId: linked.id,
        finalAmount: linked.finalAmount,
        paidAmount: paid,
        refundedAmount: refunded,
        note: 'GUEST_ORDER_CLAIMED_COMPLETED',
      });
      pointsAwarded = award.points;
      userRecord = award.user ?? created;
    }
    return {
      ...session(userRecord),
      order: publicOrder(linked),
      pointsAwarded,
      estimatedPoints: earnedPoints(linked.finalAmount),
    };
  });
  await sendEmail('AUTH_VERIFY', result.user.email, {
    fullName: result.user.fullName,
    link: `${env.CORS_ORIGIN.split(',')[0]!.trim()}/dang-nhap?verifyToken=${encodeURIComponent(verificationToken)}`,
  });
  return { ...result, emailVerificationSent: true };
}
