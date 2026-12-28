import type { Role } from '@prisma/client';
import type { RequestHandler } from 'express';
import { isStaffTotpEnforced } from '../config/env';
import { AppError } from '../lib/errors';

function buildRoleGuard(allowUnenrolledTotp: boolean, ...roles: Role[]): RequestHandler {
  return (req, _res, next) => {
    if (!req.user || !roles.includes(req.user.role)) {
      next(new AppError(403, 'AUTH_FORBIDDEN', 'Bạn không có quyền thực hiện thao tác này.'));
      return;
    }
    if (req.user.mustChangePassword) {
      next(
        new AppError(403, 'PASSWORD_CHANGE_REQUIRED', 'Vui lòng đổi mật khẩu trước khi tiếp tục.'),
      );
      return;
    }
    if (
      !allowUnenrolledTotp &&
      req.user.role !== 'MEMBER' &&
      isStaffTotpEnforced() &&
      !req.user.totpEnabledAt
    ) {
      next(
        new AppError(
          403,
          'TOTP_SETUP_REQUIRED',
          'Vui lòng thiết lập xác thực 2FA trước khi sử dụng trang quản trị.',
        ),
      );
      return;
    }
    next();
  };
}

export const requireRole = (...roles: Role[]): RequestHandler => buildRoleGuard(false, ...roles);

export const requireRoleAllowTotpSetup = (...roles: Role[]): RequestHandler =>
  buildRoleGuard(true, ...roles);
