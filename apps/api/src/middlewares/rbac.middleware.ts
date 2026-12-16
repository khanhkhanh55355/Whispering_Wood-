import type { Role } from '@prisma/client';
import type { RequestHandler } from 'express';
import { AppError } from '../lib/errors';
export const requireRole =
  (...roles: Role[]): RequestHandler =>
  (req, _res, next) => {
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
    next();
  };
