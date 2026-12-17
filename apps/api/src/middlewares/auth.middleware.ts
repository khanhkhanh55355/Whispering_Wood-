import type { User } from '@prisma/client';
import type { RequestHandler } from 'express';
import { prisma } from '../lib/prisma';
import { AppError } from '../lib/errors';
import { verifyAccessToken } from '../lib/crypto';
import { asyncHandler } from './validate.middleware';
declare global {
  namespace Express {
    interface Request {
      user?: User;
    }
  }
}
export const optionalAuth: RequestHandler = asyncHandler(async (req, _res, next) => {
  const header = req.get('authorization');
  const token = header
    ? header.startsWith('Bearer ')
      ? header.slice(7)
      : ''
    : req.cookies?.accessToken;
  if (!header && !token) {
    next();
    return;
  }
  let claims;
  try {
    claims = verifyAccessToken(token);
  } catch {
    throw new AppError(401, 'AUTH_INVALID_CREDENTIALS', 'Phiên đăng nhập không hợp lệ.');
  }
  const user = await prisma.user.findUnique({ where: { id: claims.id } });
  if (!user || user.isDeleted || user.deletionScheduledAt)
    throw new AppError(401, 'AUTH_INVALID_CREDENTIALS', 'Phiên đăng nhập không hợp lệ.');
  if (user.isSuspended) throw new AppError(403, 'ACCOUNT_SUSPENDED', 'Tài khoản đã bị tạm khóa.');
  if (user.tokenVersion !== claims.tokenVersion)
    throw new AppError(401, 'AUTH_INVALID_CREDENTIALS', 'Phiên đăng nhập đã hết hiệu lực.');
  req.user = user;
  next();
});
export const requireAuth: RequestHandler[] = [
  optionalAuth,
  (req, _res, next) =>
    next(
      req.user ? undefined : new AppError(401, 'AUTH_INVALID_CREDENTIALS', 'Vui lòng đăng nhập.'),
    ),
];
