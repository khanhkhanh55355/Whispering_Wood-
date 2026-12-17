import type { User } from '@prisma/client';
import { Prisma } from '@prisma/client';
import { env } from '../config/env';
import { prisma } from '../lib/prisma';
import { AppError } from '../lib/errors';
import {
  hashPassword,
  verifyPassword,
  signAccessToken,
  newAuthToken,
  hashToken,
} from '../lib/crypto';
import { verifyGoogleIdToken } from '../integrations/google-oauth.adapter';
import { sendEmail } from '../integrations/resend.adapter';
import { logger } from '../lib/logger';
import type { z } from 'zod';
import type { registerSchema } from '../validators/auth.schema';
export const publicUser = (user: User) => ({
  id: user.id,
  email: user.email,
  fullName: user.fullName,
  phone: user.phone,
  role: user.role,
  tier: user.tier,
  availablePoints: user.availablePoints,
  lifetimePoints: user.lifetimePoints,
  birthday: user.birthday,
  preferredLocale: user.preferredLocale,
  emailVerifiedAt: user.emailVerifiedAt,
  mustChangePassword: user.mustChangePassword,
  isSuspended: user.isSuspended,
  isDeleted: user.isDeleted,
  deletionScheduledAt: user.deletionScheduledAt,
  createdAt: user.createdAt,
});
export const session = (user: User) => ({
  user: publicUser(user),
  accessToken: signAccessToken(user),
});
function checkAccount(user: User | null): asserts user is User {
  if (!user || user.isDeleted)
    throw new AppError(401, 'AUTH_INVALID_CREDENTIALS', 'Email hoặc mật khẩu không đúng.');
  if (user.deletionScheduledAt)
    throw new AppError(
      403,
      'ACCOUNT_PENDING_DELETION',
      'Tài khoản đang trong hàng chờ xóa (7 ngày). Vui lòng liên hệ CSKH để được hỗ trợ khôi phục.',
    );
  if (user.isSuspended) throw new AppError(403, 'ACCOUNT_SUSPENDED', 'Tài khoản đã bị tạm khóa.');
}
export async function register(data: z.infer<typeof registerSchema>) {
  if (await prisma.user.findUnique({ where: { email: data.email } }))
    throw new AppError(409, 'EMAIL_ALREADY_EXISTS', 'Email đã được sử dụng.');
  const token = newAuthToken();
  const passwordHash = await hashPassword(data.password);
  let user: User;
  try {
    user = await prisma.$transaction(async (tx) => {
      const { password: _password, ...profile } = data;
      const created = await tx.user.create({ data: { ...profile, passwordHash, role: 'MEMBER' } });
      await tx.authToken.create({
        data: {
          userId: created.id,
          tokenHash: hashToken(token),
          purpose: 'EMAIL_VERIFY',
          expiresAt: new Date(Date.now() + 24 * 3600_000),
        },
      });
      return created;
    });
  } catch (e) {
    if (e instanceof Prisma.PrismaClientKnownRequestError && e.code === 'P2002')
      throw new AppError(409, 'EMAIL_ALREADY_EXISTS', 'Email đã được sử dụng.');
    throw e;
  }
  await sendEmail('AUTH_VERIFY', user.email, {
    link: `${env.CORS_ORIGIN.split(',')[0]!.trim()}/dang-nhap?verifyToken=${encodeURIComponent(token)}`,
  });
  return publicUser(user);
}
export async function login(email: string, password: string) {
  const user = await prisma.user.findUnique({ where: { email } });
  const valid = await verifyPassword(
    password,
    user?.passwordHash ?? '$2b$12$R9h/cIPz0gi.URNNX3kh2OPST9/PgBkqquzi.Ss7KIUgO2t0jWMUW',
  );
  let accepted = Boolean(user?.passwordHash && valid);
  if (user && user.role !== 'MEMBER' && !user.isDeleted) {
    const outcome = await prisma.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT id FROM "User" WHERE id = ${user.id}::uuid FOR UPDATE`;
      const current = await tx.user.findUniqueOrThrow({ where: { id: user.id } });
      if (current.loginLockedUntil && current.loginLockedUntil > new Date())
        return { accepted: false, alert: false };
      if (
        valid &&
        current.passwordHash === user.passwordHash &&
        current.tokenVersion === user.tokenVersion
      ) {
        checkAccount(current);
        await tx.user.update({
          where: { id: user.id },
          data: { failedLoginCount: 0, loginLockedUntil: null },
        });
        return { accepted: true, alert: true };
      }
      const failures = (current.loginLockedUntil ? 0 : current.failedLoginCount) + 1;
      await tx.user.update({
        where: { id: user.id },
        data: {
          failedLoginCount: failures,
          loginLockedUntil: failures >= 5 ? new Date(Date.now() + 15 * 60000) : null,
        },
      });
      return { accepted: false, alert: failures === 5 };
    });
    accepted = outcome.accepted;
    if (outcome.alert) {
      try {
        await sendEmail('SECURITY_ALERT', user.email, {
          event: accepted
            ? 'Đăng nhập tài khoản nội bộ thành công.'
            : 'Tài khoản tạm khóa 15 phút sau nhiều lần đăng nhập sai.',
        });
      } catch {
        logger.error('security_email_failed');
      }
    }
  }
  if (!accepted)
    throw new AppError(401, 'AUTH_INVALID_CREDENTIALS', 'Email hoặc mật khẩu không đúng.');
  checkAccount(user);
  return session(user);
}
export async function googleLogin(idToken: string) {
  const google = await verifyGoogleIdToken(idToken);
  let user = await prisma.user.findUnique({ where: { googleId: google.googleId } });
  if (!user) {
    const existing = await prisma.user.findUnique({ where: { email: google.email } });
    if (existing) {
      checkAccount(existing);
      if (existing.role !== 'MEMBER' || !google.authoritativeEmail || existing.googleId)
        throw new AppError(403, 'AUTH_FORBIDDEN', 'Vui lòng đăng nhập bằng mật khẩu.');
      const linked = await prisma.user.updateMany({
        where: {
          id: existing.id,
          email: google.email,
          googleId: null,
          role: 'MEMBER',
          isSuspended: false,
          isDeleted: false,
          deletionScheduledAt: null,
          tokenVersion: existing.tokenVersion,
        },
        data: { googleId: google.googleId, emailVerifiedAt: new Date() },
      });
      if (!linked.count)
        throw new AppError(
          403,
          'AUTH_FORBIDDEN',
          'Thông tin tài khoản đã thay đổi. Vui lòng đăng nhập lại.',
        );
      user = await prisma.user.findUniqueOrThrow({ where: { id: existing.id } });
      if (user.googleId !== google.googleId || user.tokenVersion !== existing.tokenVersion)
        throw new AppError(
          403,
          'AUTH_FORBIDDEN',
          'Liên kết Google đã thay đổi. Vui lòng đăng nhập lại.',
        );
    } else
      user = await prisma.user.create({
        data: {
          email: google.email,
          googleId: google.googleId,
          fullName: google.fullName,
          emailVerifiedAt: new Date(),
          role: 'MEMBER',
        },
      });
  }
  checkAccount(user);
  if (user.role !== 'MEMBER')
    throw new AppError(403, 'AUTH_FORBIDDEN', 'Google chỉ dành cho thành viên.');
  return session(user);
}
export async function forgotPassword(email: string) {
  const user = await prisma.user.findUnique({ where: { email } });
  if (!user || user.isDeleted || user.isSuspended || user.deletionScheduledAt) return;
  const token = newAuthToken();
  const recipient = await prisma.$transaction(async (tx) => {
    await tx.$queryRaw`SELECT id FROM "User" WHERE id = ${user.id}::uuid FOR UPDATE`;
    const current = await tx.user.findUnique({ where: { id: user.id } });
    if (
      !current ||
      current.isDeleted ||
      current.isSuspended ||
      current.deletionScheduledAt ||
      current.email !== email ||
      current.tokenVersion !== user.tokenVersion
    )
      return undefined;
    await tx.authToken.updateMany({
      where: { userId: user.id, purpose: 'PASSWORD_RESET', usedAt: null },
      data: { usedAt: new Date() },
    });
    await tx.authToken.create({
      data: {
        userId: user.id,
        tokenHash: hashToken(token),
        purpose: 'PASSWORD_RESET',
        expiresAt: new Date(Date.now() + 15 * 60_000),
      },
    });
    return current.email;
  });
  if (recipient)
    await sendEmail('AUTH_RESET', recipient, {
      link: `${env.CORS_ORIGIN.split(',')[0]!.trim()}/quen-mat-khau?resetToken=${encodeURIComponent(token)}`,
    });
}
export async function consumeToken(
  token: string,
  purpose: 'EMAIL_VERIFY' | 'PASSWORD_RESET',
  password?: string,
) {
  const passwordHash = password ? await hashPassword(password) : undefined;
  return prisma.$transaction(async (tx) => {
    const auth = await tx.authToken.findUnique({ where: { tokenHash: hashToken(token) } });
    if (!auth || auth.purpose !== purpose)
      throw new AppError(400, 'AUTH_TOKEN_INVALID', 'Token không hợp lệ hoặc đã hết hạn.');
    await tx.$queryRaw`SELECT id FROM "User" WHERE id = ${auth.userId}::uuid FOR UPDATE`;
    const user = await tx.user.findUnique({ where: { id: auth.userId } });
    checkAccount(user);
    const consumed = await tx.authToken.updateMany({
      where: { id: auth.id, usedAt: null, expiresAt: { gt: new Date() } },
      data: { usedAt: new Date() },
    });
    if (consumed.count !== 1)
      throw new AppError(400, 'AUTH_TOKEN_INVALID', 'Token không hợp lệ hoặc đã hết hạn.');
    const updated = await tx.user.update({
      where: { id: auth.userId },
      data:
        purpose === 'EMAIL_VERIFY'
          ? { emailVerifiedAt: new Date() }
          : { passwordHash, mustChangePassword: false, tokenVersion: { increment: 1 } },
    });
    if (purpose === 'PASSWORD_RESET')
      await tx.authToken.deleteMany({ where: { userId: user.id, usedAt: null } });
    return publicUser(updated);
  });
}
export async function changePassword(user: User, currentPassword: string, password: string) {
  if (!user.passwordHash || !(await verifyPassword(currentPassword, user.passwordHash)))
    throw new AppError(401, 'AUTH_INVALID_CREDENTIALS', 'Mật khẩu hiện tại không đúng.');
  const passwordHash = await hashPassword(password);
  return prisma.$transaction(async (tx) => {
    await tx.$queryRaw`SELECT id FROM "User" WHERE id = ${user.id}::uuid FOR UPDATE`;
    const updated = await tx.user.updateMany({
      where: {
        id: user.id,
        tokenVersion: user.tokenVersion,
        isDeleted: false,
        isSuspended: false,
        deletionScheduledAt: null,
      },
      data: { passwordHash, mustChangePassword: false, tokenVersion: { increment: 1 } },
    });
    if (!updated.count)
      throw new AppError(401, 'AUTH_INVALID_CREDENTIALS', 'Phiên đăng nhập đã hết hiệu lực.');
    await tx.authToken.deleteMany({ where: { userId: user.id, usedAt: null } });
    return session(await tx.user.findUniqueOrThrow({ where: { id: user.id } }));
  });
}
export async function logout(user: User) {
  await prisma.user.update({ where: { id: user.id }, data: { tokenVersion: { increment: 1 } } });
}
