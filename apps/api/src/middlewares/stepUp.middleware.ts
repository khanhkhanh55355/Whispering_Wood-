import type { RequestHandler } from 'express';
import { prisma } from '../lib/prisma';
import { AppError } from '../lib/errors';
import { decryptTotpSecret, verifyTotpCode } from '../lib/totp';
import { asyncHandler } from './validate.middleware';

/**
 * Step-Up TOTP verification for high-risk Admin operations (refunds, manual payment matching,
 * staff creation/deletion/2FA reset, and store settings changes).
 * Enforced whenever the authenticated Admin has TOTP enabled (mandatory in production).
 */
export const requireStepUpTotp: RequestHandler = asyncHandler(async (req, _res, next) => {
  const actor = req.user;
  if (!actor || !actor.totpEnabledAt || !actor.totpSecretEnc) {
    next();
    return;
  }
  const code = req.get('x-step-up-totp')?.trim();
  if (!code) {
    throw new AppError(
      403,
      'STEP_UP_TOTP_REQUIRED',
      'Thao tác nhạy cảm yêu cầu nhập mã xác thực 2FA 6 chữ số.',
    );
  }
  await prisma.$transaction(async (tx) => {
    await tx.$queryRaw`SELECT id FROM "User" WHERE id = ${actor.id}::uuid FOR UPDATE`;
    const current = await tx.user.findUnique({ where: { id: actor.id } });
    if (
      !current ||
      current.isDeleted ||
      current.isSuspended ||
      current.tokenVersion !== actor.tokenVersion
    )
      throw new AppError(401, 'AUTH_INVALID_CREDENTIALS', 'Phiên đăng nhập đã hết hiệu lực.');
    if (!current.totpEnabledAt || !current.totpSecretEnc) return;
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
    const check = verifyTotpCode(secret, code, { lastUsedStep: current.totpLastUsedStep });
    if (!check.valid)
      throw new AppError(401, 'AUTH_INVALID_TOTP', 'Mã xác thực 2FA không đúng hoặc đã sử dụng.');
    await tx.user.update({
      where: { id: current.id },
      data: { totpLastUsedStep: check.step },
    });
  });
  next();
});
