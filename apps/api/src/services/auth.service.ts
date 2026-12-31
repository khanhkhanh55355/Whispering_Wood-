import type { Role, User } from '@prisma/client';
import { Prisma } from '@prisma/client';
import { env, isStaffTotpEnforced } from '../config/env';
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
import { canonicalEmail } from '../lib/canonical';
import {
  loginChallengeRequired,
  loginPairLocked,
  recordLoginFailure,
  recordLoginSuccess,
  reserveLoginAlert,
} from '../lib/login-abuse';
import { verifyTurnstile } from '../integrations/turnstile.adapter';
import {
  buildTotpUri,
  decryptTotpSecret,
  encryptTotpSecret,
  generateRecoveryCodes,
  generateTotpSecret,
  hashRecoveryCode,
  verifyAndConsumeRecoveryCode,
  verifyTotpCode,
} from '../lib/totp';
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
  totpEnabled: Boolean(user.totpEnabledAt),
  totpRequired: user.role !== 'MEMBER' && isStaffTotpEnforced() && !user.totpEnabledAt,
  ...(user.role !== 'MEMBER' ? { recoveryCodesRemaining: user.totpRecoveryHashes.length } : {}),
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
      const created = await tx.user.create({
        data: {
          ...profile,
          canonicalEmail: canonicalEmail(profile.email),
          passwordHash,
          role: 'MEMBER',
        },
      });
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
  try {
    await sendEmail('AUTH_VERIFY', user.email, {
      fullName: user.fullName,
      link: `${env.CORS_ORIGIN.split(',')[0]!.trim()}/dang-nhap?verifyToken=${encodeURIComponent(token)}`,
    });
  } catch (err) {
    await prisma
      .$transaction([
        prisma.authToken.deleteMany({ where: { userId: user.id } }),
        prisma.user.deleteMany({ where: { id: user.id, emailVerifiedAt: null } }),
      ])
      .catch(() => undefined);
    throw err;
  }
  return publicUser(user);
}
export type LoginPortal = 'storefront' | 'admin';

function matchesLoginPortal(
  user: { role: Role; isDeleted: boolean } | null | undefined,
  portal: LoginPortal,
): boolean {
  if (!user || user.isDeleted) return false;
  return portal === 'admin' ? user.role !== 'MEMBER' : user.role === 'MEMBER';
}

export async function login(
  email: string,
  password: string,
  context: {
    ip: string;
    turnstileToken?: string;
    totpCode?: string;
    recoveryCode?: string;
    portal?: LoginPortal;
  } = {
    ip: 'unknown',
  },
) {
  const portal: LoginPortal = context.portal ?? 'storefront';
  const user = await prisma.user.findUnique({ where: { email } });
  const targetUser = matchesLoginPortal(user, portal) ? user : null;
  let challengeVerified = !env.TURNSTILE_SECRET_KEY && env.NODE_ENV !== 'production';
  if (loginChallengeRequired(targetUser?.id, context.ip) || context.turnstileToken) {
    await verifyTurnstile(context.turnstileToken, context.ip, 'login');
    challengeVerified = true;
  }
  const valid = await verifyPassword(
    password,
    targetUser?.passwordHash ?? '$2b$12$R9h/cIPz0gi.URNNX3kh2OPST9/PgBkqquzi.Ss7KIUgO2t0jWMUW',
  );
  if (!targetUser) {
    if (!challengeVerified && loginChallengeRequired(undefined, context.ip))
      throw new AppError(403, 'TURNSTILE_REQUIRED', 'Vui lòng hoàn tất xác minh.');
    recordLoginFailure(undefined, context.ip);
    throw new AppError(401, 'AUTH_INVALID_CREDENTIALS', 'Email hoặc mật khẩu không đúng.');
  }
  const outcome = await prisma.$transaction(async (tx) => {
    await tx.$queryRaw`SELECT id FROM "User" WHERE id = ${targetUser.id}::uuid FOR UPDATE`;
    const current = await tx.user.findUnique({ where: { id: targetUser.id } });
    if (
      !current ||
      !matchesLoginPortal(current, portal) ||
      current.tokenVersion !== targetUser.tokenVersion ||
      current.passwordHash !== targetUser.passwordHash
    )
      return { user: null, alert: false, invalidTotp: false };
    // Concurrent attempts may have crossed the threshold while bcrypt was running.
    if (!challengeVerified && loginChallengeRequired(current.id, context.ip))
      throw new AppError(403, 'TURNSTILE_REQUIRED', 'Vui lòng hoàn tất xác minh.');
    if (
      (current.loginLockedUntil && current.loginLockedUntil > new Date()) ||
      loginPairLocked(current.id, context.ip)
    )
      return { user: null, alert: false, invalidTotp: false };
    if (current.passwordHash && valid) {
      checkAccount(current);
      let totpStep: number | undefined;
      let nextRecoveryHashes: string[] | undefined;
      let usedRecoveryCode = false;
      if (current.role !== 'MEMBER' && current.totpEnabledAt && current.totpSecretEnc) {
        if (!context.totpCode && !context.recoveryCode)
          throw new AppError(401, 'TOTP_REQUIRED', 'Vui lòng nhập mã xác thực 2FA 6 chữ số.');
        if (context.recoveryCode) {
          const check = verifyAndConsumeRecoveryCode(
            context.recoveryCode,
            current.totpRecoveryHashes,
          );
          if (!check.matched) {
            const failure = recordLoginFailure(current.id, context.ip);
            await tx.user.update({
              where: { id: current.id },
              data: { failedLoginCount: failure.accountFailures },
            });
            return {
              user: null,
              alert: failure.pairFailures === 5 && reserveLoginAlert(current.id),
              invalidTotp: true,
              usedRecoveryCode: false,
            };
          }
          nextRecoveryHashes = check.remainingHashes;
          usedRecoveryCode = true;
        } else {
          let secret: string;
          try {
            secret = decryptTotpSecret(current.totpSecretEnc);
          } catch {
            throw new AppError(
              500,
              'TOTP_DECRYPT_FAILED',
              'Không thể xác minh 2FA. Vui lòng liên hệ quản trị viên.',
            );
          }
          const check = verifyTotpCode(secret, context.totpCode!, {
            lastUsedStep: current.totpLastUsedStep,
          });
          if (!check.valid) {
            const failure = recordLoginFailure(current.id, context.ip);
            await tx.user.update({
              where: { id: current.id },
              data: { failedLoginCount: failure.accountFailures },
            });
            return {
              user: null,
              alert: failure.pairFailures === 5 && reserveLoginAlert(current.id),
              invalidTotp: true,
              usedRecoveryCode: false,
            };
          }
          totpStep = check.step;
        }
      }
      const updated = await tx.user.update({
        where: { id: current.id },
        data: {
          failedLoginCount: 0,
          loginLockedUntil: null,
          ...(totpStep !== undefined ? { totpLastUsedStep: totpStep } : {}),
          ...(nextRecoveryHashes !== undefined ? { totpRecoveryHashes: nextRecoveryHashes } : {}),
        },
      });
      if (current.role !== 'MEMBER') {
        await tx.auditLog.create({
          data: {
            actorId: current.id,
            actorRole: current.role,
            action: usedRecoveryCode ? 'TOTP_RECOVERY_USED' : 'ADMIN_LOGIN_SUCCESS',
            entityType: 'User',
            entityId: current.id,
            ...(usedRecoveryCode
              ? { afterJson: { recoveryCodesRemaining: nextRecoveryHashes?.length ?? 0 } }
              : {}),
          },
        });
      }
      recordLoginSuccess(current.id, context.ip);
      return {
        user: updated,
        alert: usedRecoveryCode || (current.role !== 'MEMBER' && reserveLoginAlert(current.id)),
        invalidTotp: false,
        usedRecoveryCode,
      };
    }
    const failure = recordLoginFailure(current.id, context.ip);
    const hardLock = current.role === 'MEMBER' && failure.accountFailures >= 5;
    await tx.user.update({
      where: { id: current.id },
      data: {
        failedLoginCount: failure.accountFailures,
        loginLockedUntil: hardLock ? new Date(Date.now() + 15 * 60000) : null,
      },
    });
    return {
      user: null,
      alert: (hardLock || failure.pairFailures === 5) && reserveLoginAlert(current.id),
      invalidTotp: false,
      usedRecoveryCode: false,
    };
  });
  if (outcome.alert) {
    try {
      await sendEmail('SECURITY_ALERT', targetUser.email, {
        title:
          targetUser.role === 'MEMBER'
            ? 'Cảnh báo bảo mật tài khoản'
            : 'Cảnh báo bảo mật tài khoản nội bộ',
        event: outcome.usedRecoveryCode
          ? 'Đăng nhập tài khoản nội bộ bằng mã khôi phục 2FA một lần.'
          : outcome.user
            ? 'Đăng nhập tài khoản nội bộ thành công.'
            : 'Nhiều lần đăng nhập sai. Vui lòng kiểm tra bảo mật tài khoản.',
        actionHint:
          targetUser.role === 'MEMBER'
            ? 'Nếu không phải bạn, hãy đặt lại mật khẩu và liên hệ CSKH Whispering Woods ngay.'
            : 'Nếu không phải bạn, hãy đổi mật khẩu và liên hệ chủ shop ngay.',
      });
    } catch {
      logger.error('security_email_failed');
    }
  }
  if (outcome.invalidTotp)
    throw new AppError(401, 'AUTH_INVALID_TOTP', 'Mã xác thực 2FA không đúng hoặc đã sử dụng.');
  if (!outcome.user)
    throw new AppError(401, 'AUTH_INVALID_CREDENTIALS', 'Email hoặc mật khẩu không đúng.');
  return session(outcome.user);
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
      await prisma.$transaction(async (tx) => {
        await tx.$queryRaw`SELECT id FROM "User" WHERE id = ${existing.id}::uuid FOR UPDATE`;
        const linked = await tx.user.updateMany({
          where: {
            id: existing.id,
            email: google.email,
            googleId: null,
            role: 'MEMBER',
            isSuspended: false,
            isDeleted: false,
            deletionScheduledAt: null,
            tokenVersion: existing.tokenVersion,
            emailVerifiedAt: existing.emailVerifiedAt,
            passwordHash: existing.passwordHash,
          },
          data: {
            googleId: google.googleId,
            emailVerifiedAt: new Date(),
            canonicalEmail: canonicalEmail(google.email),
            tokenVersion: { increment: 1 },
            ...(existing.emailVerifiedAt === null ? { passwordHash: null } : {}),
          },
        });
        if (!linked.count)
          throw new AppError(
            403,
            'AUTH_FORBIDDEN',
            'Thông tin tài khoản đã thay đổi. Vui lòng đăng nhập lại.',
          );
        if (existing.emailVerifiedAt === null)
          await tx.authToken.deleteMany({ where: { userId: existing.id, usedAt: null } });
      });
      user = await prisma.user.findUniqueOrThrow({ where: { id: existing.id } });
      if (user.googleId !== google.googleId || user.tokenVersion !== existing.tokenVersion + 1)
        throw new AppError(
          403,
          'AUTH_FORBIDDEN',
          'Liên kết Google đã thay đổi. Vui lòng đăng nhập lại.',
        );
      if (existing.emailVerifiedAt !== null) {
        try {
          await sendEmail('SECURITY_ALERT', user.email, {
            title: 'Cảnh báo bảo mật tài khoản',
            event: 'Tài khoản vừa liên kết đăng nhập Google.',
            actionHint:
              'Nếu không phải bạn thực hiện, hãy đổi mật khẩu và liên hệ CSKH Whispering Woods ngay.',
          });
        } catch {
          logger.error('security_email_failed');
        }
      }
    } else
      user = await prisma.user.create({
        data: {
          email: google.email,
          canonicalEmail: canonicalEmail(google.email),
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
    await tx.user.update({
      where: { id: current.id },
      data: { canonicalEmail: canonicalEmail(current.email) },
    });
    if (
      await tx.authToken.findFirst({
        where: {
          userId: current.id,
          purpose: 'PASSWORD_RESET',
          createdAt: { gte: new Date(Date.now() - 90_000) },
        },
      })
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
    return { email: current.email, fullName: current.fullName };
  });
  if (recipient)
    await sendEmail('AUTH_RESET', recipient.email, {
      fullName: recipient.fullName,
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
export async function setupTotp(user: User) {
  if (user.role === 'MEMBER')
    throw new AppError(403, 'AUTH_FORBIDDEN', '2FA chỉ áp dụng cho tài khoản nội bộ.');
  return prisma.$transaction(async (tx) => {
    await tx.$queryRaw`SELECT id FROM "User" WHERE id = ${user.id}::uuid FOR UPDATE`;
    const current = await tx.user.findUnique({ where: { id: user.id } });
    if (!current || current.isDeleted || current.isSuspended || current.role === 'MEMBER')
      throw new AppError(401, 'AUTH_INVALID_CREDENTIALS', 'Phiên đăng nhập đã hết hiệu lực.');
    if (current.totpEnabledAt)
      throw new AppError(
        409,
        'TOTP_ALREADY_ENABLED',
        'Xác thực 2FA đã được bật. Vui lòng tắt trước khi thiết lập lại.',
      );
    const secret = generateTotpSecret();
    await tx.user.update({
      where: { id: current.id },
      data: { totpSecretEnc: encryptTotpSecret(secret), totpLastUsedStep: null },
    });
    return { secret, otpauthUrl: buildTotpUri(current.email, secret) };
  });
}
export async function confirmTotp(user: User, code: string) {
  if (user.role === 'MEMBER')
    throw new AppError(403, 'AUTH_FORBIDDEN', '2FA chỉ áp dụng cho tài khoản nội bộ.');
  return prisma.$transaction(async (tx) => {
    await tx.$queryRaw`SELECT id FROM "User" WHERE id = ${user.id}::uuid FOR UPDATE`;
    const current = await tx.user.findUnique({ where: { id: user.id } });
    if (
      !current ||
      current.isDeleted ||
      current.isSuspended ||
      current.tokenVersion !== user.tokenVersion
    )
      throw new AppError(401, 'AUTH_INVALID_CREDENTIALS', 'Phiên đăng nhập đã hết hiệu lực.');
    if (current.totpEnabledAt)
      throw new AppError(409, 'TOTP_ALREADY_ENABLED', 'Xác thực 2FA đã được bật.');
    if (!current.totpSecretEnc)
      throw new AppError(400, 'TOTP_SETUP_REQUIRED', 'Vui lòng khởi tạo mã 2FA trước.');
    const check = verifyTotpCode(decryptTotpSecret(current.totpSecretEnc), code);
    if (!check.valid) throw new AppError(401, 'AUTH_INVALID_TOTP', 'Mã xác thực 2FA không đúng.');
    const recoveryCodes = generateRecoveryCodes(8);
    const updated = await tx.user.update({
      where: { id: current.id },
      data: {
        totpEnabledAt: new Date(),
        totpLastUsedStep: check.step,
        totpRecoveryHashes: recoveryCodes.map(hashRecoveryCode),
        tokenVersion: { increment: 1 },
      },
    });
    await tx.auditLog.create({
      data: {
        actorId: current.id,
        actorRole: current.role,
        action: 'TOTP_ENABLE',
        entityType: 'User',
        entityId: current.id,
      },
    });
    return { ...session(updated), recoveryCodes };
  });
}
export async function regenerateRecoveryCodes(user: User, currentPassword: string, code: string) {
  if (user.role === 'MEMBER')
    throw new AppError(403, 'AUTH_FORBIDDEN', '2FA chỉ áp dụng cho tài khoản nội bộ.');
  if (!user.passwordHash || !(await verifyPassword(currentPassword, user.passwordHash)))
    throw new AppError(401, 'AUTH_INVALID_CREDENTIALS', 'Mật khẩu hiện tại không đúng.');
  return prisma.$transaction(async (tx) => {
    await tx.$queryRaw`SELECT id FROM "User" WHERE id = ${user.id}::uuid FOR UPDATE`;
    const current = await tx.user.findUnique({ where: { id: user.id } });
    if (
      !current ||
      current.isDeleted ||
      current.isSuspended ||
      current.tokenVersion !== user.tokenVersion
    )
      throw new AppError(401, 'AUTH_INVALID_CREDENTIALS', 'Phiên đăng nhập đã hết hiệu lực.');
    if (!current.totpEnabledAt || !current.totpSecretEnc)
      throw new AppError(400, 'TOTP_NOT_ENABLED', 'Tài khoản chưa bật xác thực 2FA.');
    const check = verifyTotpCode(decryptTotpSecret(current.totpSecretEnc), code, {
      lastUsedStep: current.totpLastUsedStep,
    });
    if (!check.valid)
      throw new AppError(401, 'AUTH_INVALID_TOTP', 'Mã xác thực 2FA không đúng hoặc đã sử dụng.');
    const recoveryCodes = generateRecoveryCodes(8);
    const updated = await tx.user.update({
      where: { id: current.id },
      data: {
        totpLastUsedStep: check.step,
        totpRecoveryHashes: recoveryCodes.map(hashRecoveryCode),
        tokenVersion: { increment: 1 },
      },
    });
    await tx.auditLog.create({
      data: {
        actorId: current.id,
        actorRole: current.role,
        action: 'TOTP_RECOVERY_REGENERATED',
        entityType: 'User',
        entityId: current.id,
      },
    });
    return { ...session(updated), recoveryCodes };
  });
}
export async function disableTotp(user: User, currentPassword: string, code: string) {
  if (user.role === 'MEMBER')
    throw new AppError(403, 'AUTH_FORBIDDEN', '2FA chỉ áp dụng cho tài khoản nội bộ.');
  if (!user.passwordHash || !(await verifyPassword(currentPassword, user.passwordHash)))
    throw new AppError(401, 'AUTH_INVALID_CREDENTIALS', 'Mật khẩu hiện tại không đúng.');
  return prisma.$transaction(async (tx) => {
    await tx.$queryRaw`SELECT id FROM "User" WHERE id = ${user.id}::uuid FOR UPDATE`;
    const current = await tx.user.findUnique({ where: { id: user.id } });
    if (
      !current ||
      current.isDeleted ||
      current.isSuspended ||
      current.tokenVersion !== user.tokenVersion
    )
      throw new AppError(401, 'AUTH_INVALID_CREDENTIALS', 'Phiên đăng nhập đã hết hiệu lực.');
    if (!current.totpEnabledAt || !current.totpSecretEnc)
      throw new AppError(400, 'TOTP_NOT_ENABLED', 'Tài khoản chưa bật xác thực 2FA.');
    const check = verifyTotpCode(decryptTotpSecret(current.totpSecretEnc), code, {
      lastUsedStep: current.totpLastUsedStep,
    });
    if (!check.valid)
      throw new AppError(401, 'AUTH_INVALID_TOTP', 'Mã xác thực 2FA không đúng hoặc đã sử dụng.');
    const updated = await tx.user.update({
      where: { id: current.id },
      data: {
        totpSecretEnc: null,
        totpEnabledAt: null,
        totpLastUsedStep: null,
        totpRecoveryHashes: [],
        tokenVersion: { increment: 1 },
      },
    });
    await tx.auditLog.create({
      data: {
        actorId: current.id,
        actorRole: current.role,
        action: 'TOTP_DISABLE',
        entityType: 'User',
        entityId: current.id,
      },
    });
    return session(updated);
  });
}
