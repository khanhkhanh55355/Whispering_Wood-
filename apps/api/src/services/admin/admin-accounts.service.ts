import { Prisma, type User, type Role } from '@prisma/client';
import { z } from 'zod';
import type { accountCreateSchema, accountPatchSchema } from '../../validators/admin.schema';
import { prisma } from '../../lib/prisma';
import { AppError } from '../../lib/errors';
import { hashPassword } from '../../lib/crypto';
import { canonicalEmail } from '../../lib/canonical';
import { publicUser } from '.././auth.service';

export async function listAccounts(group: 'customers' | 'staff', page: number, limit: number) {
  const where = {
    role: group === 'customers' ? ('MEMBER' as Role) : { in: ['STAFF', 'ADMIN'] as Role[] },
    isDeleted: false,
  };
  const [users, total] = await prisma.$transaction([
    prisma.user.findMany({
      where,
      orderBy: { createdAt: 'desc' },
      skip: (page - 1) * limit,
      take: limit,
    }),
    prisma.user.count({ where }),
  ]);
  return { data: users.map(publicUser), meta: { page, limit, total } };
}

export async function getAccount(group: 'customers' | 'staff', id: string) {
  const user = await prisma.user.findFirst({
    where: {
      id,
      role: group === 'customers' ? 'MEMBER' : { in: ['STAFF', 'ADMIN'] },
      isDeleted: false,
    },
  });
  if (!user) throw new AppError(404, 'ACCOUNT_NOT_FOUND', 'Tài khoản không tồn tại.');
  return publicUser(user);
}

export async function createAccount(
  actor: User,
  group: 'customers' | 'staff',
  input: z.infer<typeof accountCreateSchema>,
) {
  if (group === 'customers' && input.role)
    throw new AppError(400, 'VALIDATION_ERROR', 'Không thể thay đổi quyền thành viên.');
  const { password, role: requestedRole, ...profile } = input;
  const role = group === 'customers' ? 'MEMBER' : (requestedRole ?? 'STAFF');
  const passwordHash = await hashPassword(password);
  try {
    return await prisma.$transaction(async (tx) => {
      const user = await tx.user.create({
        data: {
          ...profile,
          canonicalEmail: canonicalEmail(profile.email),
          role,
          passwordHash,
          mustChangePassword: role !== 'MEMBER',
        },
      });
      await tx.auditLog.create({
        data: {
          actorId: actor.id,
          actorRole: actor.role,
          action: 'ACCOUNT_CREATE',
          entityType: 'User',
          entityId: user.id,
          afterJson: JSON.parse(JSON.stringify(publicUser(user))),
        },
      });
      return publicUser(user);
    });
  } catch (e) {
    if (e instanceof Prisma.PrismaClientKnownRequestError && e.code === 'P2002')
      throw new AppError(409, 'EMAIL_ALREADY_EXISTS', 'Email đã được sử dụng.');
    throw e;
  }
}

export async function changeAccount(
  actor: User,
  group: 'customers' | 'staff',
  id: string,
  input: z.infer<typeof accountPatchSchema>,
  remove = false,
) {
  const passwordHash = input.password ? await hashPassword(input.password) : undefined;
  try {
    return await prisma.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT pg_advisory_xact_lock(918031)::text`;
      await tx.$queryRaw`SELECT id FROM "User" WHERE id = ${id}::uuid FOR UPDATE`;
      const before = await tx.user.findFirst({
        where: {
          id,
          role: group === 'customers' ? 'MEMBER' : { in: ['STAFF', 'ADMIN'] },
          isDeleted: false,
        },
      });
      if (!before) throw new AppError(404, 'ACCOUNT_NOT_FOUND', 'Tài khoản không tồn tại.');
      if (
        before.role === 'ADMIN' &&
        (remove || input.isSuspended || (input.role && input.role !== 'ADMIN'))
      ) {
        if (before.id === actor.id && input.role && input.role !== 'ADMIN')
          throw new AppError(
            400,
            'ADMIN_SELF_DEMOTION_FORBIDDEN',
            'Không thể tự hạ quyền quản trị.',
          );
        if (
          (await tx.user.count({
            where: { role: 'ADMIN', isDeleted: false, isSuspended: false, id: { not: id } },
          })) === 0
        )
          throw new AppError(
            400,
            'LAST_ADMIN_REQUIRED',
            'Không thể khóa hoặc hạ quyền Admin cuối cùng.',
          );
      }
      if (
        (group === 'customers' && input.role) ||
        (group === 'staff' && input.pointsAdjustment !== undefined)
      )
        throw new AppError(400, 'VALIDATION_ERROR', 'Trường không hợp lệ cho nhóm tài khoản.');
      const { password: _password, pointsAdjustment, reason, ...profile } = input;
      if (input.email && input.email !== before.email) {
        Object.assign(profile, {
          canonicalEmail: canonicalEmail(input.email),
          emailVerifiedAt: null,
          googleId: null,
        });
      }
      const adjusted = before.availablePoints + (pointsAdjustment ?? 0);
      if (adjusted < 0 || adjusted > 2147483647)
        throw new AppError(400, 'INVALID_POINTS', 'Điểm không hợp lệ.');
      const user = await tx.user.update({
        where: { id },
        data: remove
          ? {
              email: `deleted-${id}@anonymized.invalid`,
              canonicalEmail: null,
              emailVerifiedAt: null,
              fullName: 'Tài khoản đã xóa',
              phone: null,
              birthday: null,
              passwordHash: null,
              googleId: null,
              isDeleted: true,
              deletedAt: new Date(),
              deletionScheduledAt: null,
              tokenVersion: { increment: 1 },
            }
          : {
              ...profile,
              ...(passwordHash
                ? { passwordHash, mustChangePassword: before.role !== 'MEMBER' }
                : {}),
              ...(pointsAdjustment !== undefined ? { availablePoints: adjusted } : {}),
              tokenVersion: { increment: 1 },
            },
      });
      if (pointsAdjustment)
        await tx.pointTransaction.create({
          data: { userId: id, type: 'ADMIN_ADJUST', points: pointsAdjustment, note: reason },
        });
      if (passwordHash || (input.email && input.email !== before.email))
        await tx.authToken.deleteMany({ where: { userId: id, usedAt: null } });
      if (remove) {
        await tx.address.deleteMany({ where: { userId: id } });
        await tx.authToken.deleteMany({ where: { userId: id } });
        await tx.cartItem.deleteMany({ where: { userId: id } });
      }
      await tx.auditLog.create({
        data: {
          actorId: actor.id,
          actorRole: actor.role,
          action: remove ? 'ACCOUNT_DELETE' : 'ACCOUNT_UPDATE',
          entityType: 'User',
          entityId: id,
          beforeJson: JSON.parse(JSON.stringify(publicUser(before))),
          afterJson: JSON.parse(JSON.stringify(publicUser(user))),
          reason,
        },
      });
      return publicUser(user);
    });
  } catch (e) {
    if (e instanceof Prisma.PrismaClientKnownRequestError && e.code === 'P2002')
      throw new AppError(409, 'EMAIL_ALREADY_EXISTS', 'Email đã được sử dụng.');
    throw e;
  }
}

export async function restoreAccount(actor: User, id: string, reason: string) {
  return prisma.$transaction(async (tx) => {
    await tx.$queryRaw`SELECT id FROM "User" WHERE id = ${id}::uuid FOR UPDATE`;
    const before = await tx.user.findFirst({
      where: { id, role: 'MEMBER', isDeleted: false },
    });
    if (!before) throw new AppError(404, 'ACCOUNT_NOT_FOUND', 'Tài khoản không tồn tại.');
    if (!before.deletionScheduledAt)
      throw new AppError(
        400,
        'ACCOUNT_NOT_PENDING_DELETION',
        'Tài khoản không nằm trong hàng chờ xóa.',
      );
    if (before.deletionScheduledAt <= new Date())
      throw new AppError(
        400,
        'ACCOUNT_DELETION_EXPIRED',
        'Đã quá thời hạn 7 ngày khôi phục tài khoản.',
      );
    const after = await tx.user.update({
      where: { id },
      data: {
        deletionScheduledAt: null,
        tokenVersion: { increment: 1 },
      },
    });
    await tx.auditLog.create({
      data: {
        actorId: actor.id,
        actorRole: actor.role,
        action: 'ACCOUNT_RESTORE',
        entityType: 'User',
        entityId: id,
        beforeJson: JSON.parse(JSON.stringify(publicUser(before))),
        afterJson: JSON.parse(JSON.stringify(publicUser(after))),
        reason,
      },
    });
    return publicUser(after);
  });
}
