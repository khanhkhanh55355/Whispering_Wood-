import { Prisma, type User } from '@prisma/client';
import { createHmac } from 'node:crypto';
import { env } from '../config/env';
import { AppError } from '../lib/errors';
import { canonicalEmail } from '../lib/canonical';
import { validGuestOrderToken } from '../lib/guest-order-token';

export const checkoutDigest = (value: string) =>
  createHmac('sha256', env.JWT_ACCESS_SECRET).update(value).digest('hex');
export async function lockCheckoutIdentities(tx: Prisma.TransactionClient, identities: string[]) {
  for (const key of [...new Set(identities)].sort())
    await tx.$queryRaw`SELECT pg_advisory_xact_lock(hashtextextended(${`checkout:${key}`}, 0))::text`;
}
export function checkoutIdentities(
  user: User | null,
  phone: string,
  email?: string,
  ipHash?: string,
) {
  const emails = [...new Set([user?.email, email].filter((v): v is string => Boolean(v)))];
  const phones = [...new Set([phone, user?.phone].filter((v): v is string => Boolean(v)))];
  const where: Prisma.OrderWhereInput[] = [
    ...(user ? [{ userId: user.id }] : []),
    ...phones.map((customerPhone) => ({ customerPhone })),
    ...emails.map((address) => ({
      OR: [
        { canonicalEmail: canonicalEmail(address) },
        { canonicalEmail: null, customerEmail: { equals: address, mode: 'insensitive' as const } },
      ],
    })),
    ...(ipHash ? [{ clientIpHash: ipHash }] : []),
  ];
  const locks = [
    ...(user ? [`user:${user.id}`] : []),
    ...phones.map((v) => `phone:${checkoutDigest(v)}`),
    ...emails.map((v) => `email:${checkoutDigest(canonicalEmail(v))}`),
    ...(ipHash ? [`ip:${ipHash}`] : []),
  ];
  return { where, locks };
}
export async function checkCheckoutAbuse(
  tx: Prisma.TransactionClient,
  identities: Prisma.OrderWhereInput[],
  user: User | null,
  phone: string,
  email: string | undefined,
  verified: boolean,
  guestToken?: string,
) {
  const now = new Date();
  for (const identity of identities) {
    if (
      (await tx.order.count({
        where: { ...identity, status: 'PENDING_PAYMENT', expiresAt: { gt: now } },
      })) >= 2
    ) {
      // A submitted contact alone is not proof of ownership; guest tokens stay order-scoped.
      const candidates = await tx.order.findMany({
        where: {
          status: 'PENDING_PAYMENT',
          expiresAt: { gt: now },
          ...(user
            ? { userId: user.id }
            : {
                userId: null,
                OR: [
                  { customerPhone: phone },
                  ...(email ? [{ canonicalEmail: canonicalEmail(email) }] : []),
                ],
              }),
        },
        include: { items: { select: { quantity: true } } },
        orderBy: { createdAt: 'desc' },
        take: 2,
      });
      const error = new AppError(
        429,
        'PENDING_ORDER_LIMIT',
        'Bạn đang có 2 đơn chờ thanh toán. Vui lòng thanh toán hoặc hủy đơn trước.',
      );
      error.pendingOrders = candidates
        .filter((order) => user || validGuestOrderToken(order, guestToken))
        .map((order) => ({
          orderCode: order.orderCode,
          finalAmount: order.finalAmount,
          expiresAt: order.expiresAt.toISOString(),
          itemCount: order.items.reduce((sum, item) => sum + item.quantity, 0),
        }));
      throw error;
    }
  }
  let challengeRequired = Boolean(user && user.emailVerifiedAt === null);
  for (const identity of identities) {
    const paid = await tx.order.findFirst({
      where: { ...identity, paidAt: { not: null } },
      orderBy: { paidAt: 'desc' },
      select: { paidAt: true },
    });
    const since = new Date(Math.max(now.getTime() - 3600_000, paid?.paidAt?.getTime() ?? 0));
    const cancellations = await tx.order.findMany({
      where: {
        ...identity,
        status: { in: ['CANCELLED_BY_USER', 'CANCELLED_EXPIRED'] },
        updatedAt: { gt: since },
      },
      select: { updatedAt: true },
      orderBy: { updatedAt: 'desc' },
      take: 5,
    });
    if (
      cancellations.length >= 5 &&
      cancellations[0]!.updatedAt.getTime() + 30 * 60000 > now.getTime()
    )
      throw new AppError(
        429,
        'CHECKOUT_COOLDOWN',
        'Bạn vừa hủy hoặc bỏ quá nhiều đơn chưa thanh toán. Vui lòng thử lại sau 30 phút.',
      );
    if (cancellations.length >= 3) challengeRequired = true;
  }
  if (challengeRequired && !verified)
    throw new AppError(403, 'TURNSTILE_REQUIRED', 'Vui lòng hoàn tất xác minh.');
}
