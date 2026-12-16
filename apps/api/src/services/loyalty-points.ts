import type { Prisma } from '@prisma/client';
import { earnedPoints } from '../lib/money';

export const VIP_LIFETIME_POINTS_THRESHOLD = 10_000;

// Callers hold the order/user locks within their existing transaction.
export async function awardCompletedOrderPoints(
  tx: Prisma.TransactionClient,
  input: {
    userId: string;
    orderId: string;
    finalAmount: number;
    paidAmount: number;
    refundedAmount: number;
    note: string;
    recordZero?: boolean;
  },
) {
  const points = earnedPoints(
    Math.max(0, Math.min(input.finalAmount, input.paidAmount - input.refundedAmount)),
  );
  if (!points && !input.recordZero) return { points, user: null };
  let user = await tx.user.update({
    where: { id: input.userId },
    data: {
      availablePoints: { increment: points },
      lifetimePoints: { increment: points },
    },
  });
  if (user.lifetimePoints >= VIP_LIFETIME_POINTS_THRESHOLD && user.tier !== 'VIP') {
    user = await tx.user.update({ where: { id: user.id }, data: { tier: 'VIP' } });
  }
  await tx.pointTransaction.create({
    data: {
      userId: input.userId,
      orderId: input.orderId,
      type: 'EARN_ORDER',
      points,
      note: input.note,
    },
  });
  return { points, user };
}
