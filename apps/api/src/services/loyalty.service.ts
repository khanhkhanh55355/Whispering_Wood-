import { awardCompletedOrderPoints, VIP_LIFETIME_POINTS_THRESHOLD } from './loyalty-points';
import type { Prisma, User, Order } from '@prisma/client';
import { prisma } from '../lib/prisma';
import { AppError } from '../lib/errors';
import { earnedPoints, proportionalPoints } from '../lib/money';
import { lockOrder, publicOrder } from './orders.service';

export async function completeOrder(orderId: string, actor: User) {
  if (actor.role !== 'STAFF' || actor.mustChangePassword)
    throw new AppError(403, 'AUTH_FORBIDDEN', 'Chỉ Staff được hoàn thành đơn hàng.');
  return prisma.$transaction(async (tx) => {
    const order = await lockOrder(tx, orderId);
    if (order.status === 'COMPLETED') return publicOrder(order);
    if (
      order.status !== 'SHIPPING' ||
      !['PAID', 'PARTIALLY_REFUNDED'].includes(order.paymentStatus)
    )
      throw new AppError(
        400,
        'ORDER_INVALID_TRANSITION',
        'Chỉ hoàn thành đơn đang giao đã thanh toán.',
      );
    const paid =
      (await tx.paymentTransaction.aggregate({ where: { orderId }, _sum: { amount: true } }))._sum
        .amount ?? 0;
    const refunded =
      (await tx.refundRecord.aggregate({ where: { orderId }, _sum: { amount: true } }))._sum
        .amount ?? 0;
    if (paid < order.finalAmount)
      throw new AppError(400, 'ORDER_NOT_PAID', 'Đơn chưa được đối soát đủ tiền.');
    if (order.userId) {
      await tx.$queryRaw`SELECT id FROM "User" WHERE id = ${order.userId}::uuid FOR UPDATE`;
      await awardCompletedOrderPoints(tx, {
        userId: order.userId,
        orderId,
        finalAmount: order.finalAmount,
        paidAmount: paid,
        refundedAmount: refunded,
        note: 'ORDER_COMPLETED',
        recordZero: true,
      });
    }
    for (const item of order.items) {
      const variant = await tx.productVariant.findUniqueOrThrow({
        where: { id: item.variantId },
        select: { productId: true },
      });
      await tx.product.update({
        where: { id: variant.productId },
        data: { soldCount: { increment: item.quantity } },
      });
    }
    const completed = await tx.order.update({
      where: { id: orderId },
      data: { status: 'COMPLETED', completedAt: new Date() },
    });
    await tx.auditLog.create({
      data: {
        actorId: actor.id,
        actorRole: actor.role,
        action: 'ORDER_COMPLETE',
        entityType: 'Order',
        entityId: orderId,
        beforeJson: { status: order.status },
        afterJson: { status: 'COMPLETED' },
      },
    });
    return publicOrder(completed);
  });
}

export async function adjustPointsForRefund(
  tx: Prisma.TransactionClient,
  order: Order,
  actualPaid: number,
  cumulativeRefund: number,
) {
  if (!order.userId) return 0;
  await tx.$queryRaw`SELECT id FROM "User" WHERE id = ${order.userId}::uuid FOR UPDATE`;
  const entries = await tx.pointTransaction.findMany({
    where: { orderId: order.id, userId: order.userId },
  });
  const earned = entries
    .filter((e) => e.type === 'EARN_ORDER')
    .reduce((sum, e) => sum + e.points, 0);
  const alreadyRevoked = -entries
    .filter((e) => e.type === 'REVOKE_REFUND')
    .reduce((sum, e) => sum + e.points, 0);
  const desiredEarned = earnedPoints(
    Math.max(0, Math.min(order.finalAmount, actualPaid - cumulativeRefund)),
  );
  const revoke = Math.max(0, earned - desiredEarned - alreadyRevoked);
  const returned = entries
    .filter((e) => e.type === 'REDEEM_ORDER' && e.points > 0)
    .reduce((sum, e) => sum + e.points, 0);
  const excessPaid = Math.max(0, actualPaid - order.finalAmount);
  const productRefund = Math.min(order.finalAmount, Math.max(0, cumulativeRefund - excessPaid));
  const desiredReturn =
    cumulativeRefund >= actualPaid
      ? order.pointsUsed
      : proportionalPoints(order.pointsUsed, productRefund, order.finalAmount);
  const restore = Math.max(0, desiredReturn - returned);
  if (revoke)
    await tx.pointTransaction.create({
      data: {
        userId: order.userId,
        orderId: order.id,
        type: 'REVOKE_REFUND',
        points: -revoke,
        note: 'REFUND_REVOKE',
      },
    });
  if (restore)
    await tx.pointTransaction.create({
      data: {
        userId: order.userId,
        orderId: order.id,
        type: 'REDEEM_ORDER',
        points: restore,
        note: 'REFUND_REDEEM_RESTORE',
      },
    });
  if (restore || revoke) {
    const user = await tx.user.findUniqueOrThrow({ where: { id: order.userId } });
    const nextLifetime = Math.max(0, user.lifetimePoints - revoke);
    await tx.user.update({
      where: { id: order.userId },
      data: {
        availablePoints: { increment: restore - revoke },
        ...(revoke > 0
          ? {
              lifetimePoints: nextLifetime,
              tier: nextLifetime >= VIP_LIFETIME_POINTS_THRESHOLD ? 'VIP' : 'STANDARD',
            }
          : {}),
      },
    });
  }
  return revoke;
}
