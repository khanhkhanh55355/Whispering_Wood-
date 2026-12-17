import type { Locale, User } from '@prisma/client';
import { prisma } from '../lib/prisma';
import type { Prisma } from '@prisma/client';
import { AppError } from '../lib/errors';
import { verifyPassword } from '../lib/crypto';
import { publicUser } from './auth.service';
import { verifyGoogleIdToken } from '../integrations/google-oauth.adapter';
import { productInclude, productView } from './catalog.service';
import type { z } from 'zod';
import type {
  addressSchema,
  addressPatchSchema,
  profileSchema,
  paginationSchema,
} from '../validators/auth.schema';
export async function updateProfile(userId: string, data: z.infer<typeof profileSchema>) {
  return prisma.$transaction(async (tx) => {
    await tx.$queryRaw`SELECT id FROM "User" WHERE id = ${userId}::uuid FOR UPDATE`;
    const current = await tx.user.findUniqueOrThrow({ where: { id: userId } });
    if (
      current.birthday !== null &&
      data.birthday !== undefined &&
      current.birthday.toISOString().slice(0, 10) !== data.birthday?.toISOString().slice(0, 10)
    )
      throw new AppError(
        400,
        'BIRTHDAY_LOCKED',
        'Ngày sinh chỉ thiết lập một lần; vui lòng liên hệ CSKH nếu cần điều chỉnh.',
      );
    return publicUser(await tx.user.update({ where: { id: userId }, data }));
  });
}
export const ACCOUNT_DELETION_GRACE_DAYS = 7;
export const ACCOUNT_DELETION_GRACE_MS = ACCOUNT_DELETION_GRACE_DAYS * 24 * 60 * 60 * 1000;

export async function accountDeletionBlocker(
  tx: Prisma.TransactionClient,
  user: Pick<User, 'id' | 'availablePoints'>,
) {
  const activeOrder = await tx.order.findFirst({
    where: {
      userId: user.id,
      status: {
        in: [
          'PENDING_PAYMENT',
          'PENDING_RECONCILE',
          'PAID',
          'CONFIRMED',
          'WAITING_RESTOCK',
          'PACKING',
          'SHIPPING',
        ],
      },
    },
    select: { id: true },
  });
  const openTicket = await tx.supportConversation.findFirst({
    where: {
      type: 'ORDER_TICKET',
      status: { in: ['OPEN', 'IN_PROGRESS'] },
      OR: [{ userId: user.id }, { order: { userId: user.id } }],
    },
    select: { id: true },
  });
  if (activeOrder || openTicket) return 'ACCOUNT_HAS_ACTIVE_ORDERS';
  if (user.availablePoints < 0) return 'ACCOUNT_NEGATIVE_POINTS';
  return null;
}

export async function deleteAccount(user: User, password?: string, googleIdToken?: string) {
  if (user.passwordHash) {
    if (!password || !(await verifyPassword(password, user.passwordHash)))
      throw new AppError(401, 'AUTH_INVALID_CREDENTIALS', 'Mật khẩu xác nhận không đúng.');
  } else {
    if (!googleIdToken || !user.googleId)
      throw new AppError(401, 'AUTH_INVALID_CREDENTIALS', 'Cần xác thực lại tài khoản Google.');
    const google = await verifyGoogleIdToken(googleIdToken);
    if (google.googleId !== user.googleId || google.email !== user.email)
      throw new AppError(401, 'AUTH_INVALID_CREDENTIALS', 'Tài khoản Google không khớp.');
  }
  const deletionScheduledAt = new Date(Date.now() + ACCOUNT_DELETION_GRACE_MS);
  await prisma.$transaction(async (tx) => {
    await tx.$queryRaw`SELECT id FROM "User" WHERE id = ${user.id}::uuid FOR UPDATE`;
    const current = await tx.user.findUnique({ where: { id: user.id } });
    if (
      !current ||
      current.isDeleted ||
      current.isSuspended ||
      current.role !== 'MEMBER' ||
      current.tokenVersion !== user.tokenVersion ||
      current.passwordHash !== user.passwordHash ||
      current.googleId !== user.googleId ||
      current.email !== user.email ||
      current.deletionScheduledAt
    )
      throw new AppError(401, 'AUTH_INVALID_CREDENTIALS', 'Phiên đăng nhập đã hết hiệu lực.');
    const blocker = await accountDeletionBlocker(tx, current);
    if (blocker)
      throw new AppError(
        409,
        blocker,
        blocker === 'ACCOUNT_NEGATIVE_POINTS'
          ? 'Tài khoản còn điểm âm, vui lòng liên hệ CSKH.'
          : 'Tài khoản còn đơn hàng hoặc Ticket đang xử lý.',
      );
    const updated = await tx.user.updateMany({
      where: {
        id: user.id,
        role: 'MEMBER',
        isDeleted: false,
        deletionScheduledAt: null,
        tokenVersion: user.tokenVersion,
      },
      data: {
        deletionScheduledAt,
        tokenVersion: { increment: 1 },
      },
    });
    if (!updated.count)
      throw new AppError(401, 'AUTH_INVALID_CREDENTIALS', 'Phiên đăng nhập đã hết hiệu lực.');
    await tx.authToken.deleteMany({ where: { userId: user.id } });
    await tx.auditLog.create({
      data: {
        actorId: user.id,
        actorRole: user.role,
        action: 'ACCOUNT_DELETE_SCHEDULED',
        entityType: 'User',
        entityId: user.id,
        afterJson: { deletionScheduledAt: deletionScheduledAt.toISOString() },
        reason: `Thành viên yêu cầu xóa tài khoản (hàng chờ ${ACCOUNT_DELETION_GRACE_DAYS} ngày).`,
      },
    });
  });
  return { deletionScheduledAt: deletionScheduledAt.toISOString() };
}
export const listAddresses = (userId: string) =>
  prisma.address.findMany({
    where: { userId },
    orderBy: [{ isDefault: 'desc' }, { createdAt: 'asc' }],
  });
export async function saveAddress(userId: string, input: z.infer<typeof addressSchema>) {
  return prisma.$transaction((tx) => saveAddressInTransaction(tx, userId, input));
}
export async function saveAddressInTransaction(
  tx: Prisma.TransactionClient,
  userId: string,
  input: z.infer<typeof addressSchema>,
) {
  await tx.$queryRaw`SELECT id FROM "User" WHERE id = ${userId}::uuid FOR UPDATE`;
  const { replaceAddressId, ...data } = input;
  if (replaceAddressId) {
    const removed = await tx.address.deleteMany({ where: { id: replaceAddressId, userId } });
    if (!removed.count)
      throw new AppError(404, 'ADDRESS_NOT_FOUND', 'Địa chỉ thay thế không tồn tại.');
  }
  const count = await tx.address.count({ where: { userId } });
  if (count >= 3)
    throw new AppError(
      400,
      'ADDRESS_LIMIT_REACHED',
      'Sổ địa chỉ đã đủ 3 mục; vui lòng chọn địa chỉ thay thế.',
    );
  if (data.isDefault)
    await tx.address.updateMany({ where: { userId }, data: { isDefault: false } });
  return tx.address.create({
    data: { ...data, userId, isDefault: count === 0 || data.isDefault === true },
  });
}
export async function editAddress(
  userId: string,
  id: string,
  data: z.infer<typeof addressPatchSchema>,
) {
  return prisma.$transaction(async (tx) => {
    await tx.$queryRaw`SELECT id FROM "User" WHERE id = ${userId}::uuid FOR UPDATE`;
    if (!(await tx.address.findFirst({ where: { id, userId } })))
      throw new AppError(404, 'ADDRESS_NOT_FOUND', 'Địa chỉ không tồn tại.');
    if (data.isDefault)
      await tx.address.updateMany({ where: { userId }, data: { isDefault: false } });
    return tx.address.update({ where: { id }, data });
  });
}
export async function removeAddress(userId: string, id: string) {
  const result = await prisma.address.deleteMany({ where: { id, userId } });
  if (!result.count) throw new AppError(404, 'ADDRESS_NOT_FOUND', 'Địa chỉ không tồn tại.');
}
export async function listMyOrders(userId: string, query: z.infer<typeof paginationSchema>) {
  const { page, limit, status } = query;
  const where = { userId, ...(status ? { status } : {}) };
  const [orders, total] = await prisma.$transaction([
    prisma.order.findMany({
      where,
      include: { items: true },
      orderBy: { createdAt: 'desc' },
      skip: (page - 1) * limit,
      take: limit,
    }),
    prisma.order.count({ where }),
  ]);
  return {
    data: orders.map((order) => ({
      ...order,
      isTicketWindowOpen: order.completedAt
        ? Date.now() - order.completedAt.getTime() <= 48 * 3600_000
        : order.status !== 'COMPLETED',
    })),
    meta: { page, limit, total },
  };
}
export async function myPoints(userId: string, query: z.infer<typeof paginationSchema>) {
  const user = await prisma.user.findUniqueOrThrow({ where: { id: userId } });
  const transactions = await prisma.pointTransaction.findMany({
    where: { userId },
    orderBy: { createdAt: 'desc' },
    skip: (query.page - 1) * query.limit,
    take: query.limit,
  });
  return {
    availablePoints: user.availablePoints,
    lifetimePoints: user.lifetimePoints,
    tier: user.tier,
    transactions,
  };
}
export async function listWishlist(userId: string, locale: Locale = 'vi') {
  const rows = await prisma.wishlistItem.findMany({
    where: { userId, product: { isPublished: true } },
    include: { product: { include: productInclude } },
    orderBy: { createdAt: 'desc' },
  });
  return rows.map((row) => ({ ...productView(row.product, locale), addedAt: row.createdAt }));
}
export async function addWishlist(userId: string, productId: string) {
  const product = await prisma.product.findFirst({
    where: { id: productId, isPublished: true },
    select: { id: true },
  });
  if (!product) throw new AppError(404, 'PRODUCT_NOT_FOUND', 'Không tìm thấy sản phẩm.');
  const item = await prisma.wishlistItem.upsert({
    where: { userId_productId: { userId, productId } },
    create: { userId, productId },
    update: {},
  });
  return { id: item.id, productId: item.productId, createdAt: item.createdAt };
}
export async function removeWishlist(userId: string, productId: string) {
  await prisma.wishlistItem.deleteMany({ where: { userId, productId } });
}
