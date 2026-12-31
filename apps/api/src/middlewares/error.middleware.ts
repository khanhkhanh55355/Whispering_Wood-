import type { NextFunction, Request, Response } from 'express';
import { ZodError } from 'zod';
import { AppError } from '../lib/errors';
import { logger } from '../lib/logger';

const SAFE_PATH_PREFIXES = [
  '/api/v1/health',
  '/api/v1/auth',
  '/api/v1/me',
  '/api/v1/admin',
  '/api/v1/orders',
  '/api/v1/webhooks',
  '/api/v1/cart',
  '/api/v1/support',
  '/api/v1/staff',
] as const;

function resolveLogPath(req: Request): string {
  if (req.route) return `${req.baseUrl}${req.route.path}`;
  const matched = SAFE_PATH_PREFIXES.find(
    (prefix) => req.path === prefix || req.path.startsWith(`${prefix}/`),
  );
  return matched ?? '/unresolved';
}

export function errorMiddleware(
  err: unknown,
  req: Request,
  res: Response,
  _next: NextFunction,
): void {
  if (err instanceof AppError && err.code === 'VOUCHER_INVALID_OR_EXPIRED')
    res.locals.voucherMiss = true;
  if (typeof err === 'object' && err !== null && 'type' in err) {
    if (err.type === 'entity.parse.failed') {
      err = new AppError(400, 'VALIDATION_ERROR', 'Nội dung JSON không hợp lệ.');
    } else if (err.type === 'entity.too.large') {
      err = new AppError(413, 'PAYLOAD_TOO_LARGE', 'Dữ liệu gửi lên vượt quá giới hạn cho phép.');
    }
  }
  const statusCode = err instanceof AppError ? err.statusCode : err instanceof ZodError ? 400 : 500;
  const log = statusCode >= 500 ? logger.error : logger.warn;
  log(req.path === '/api/v1/webhooks/sepay' ? 'sepay_request_failed' : 'request_failed', {
    requestId: res.locals.requestId,
    cause:
      err instanceof AppError
        ? 'application'
        : err instanceof ZodError
          ? 'validation'
          : err instanceof Error && err.name.startsWith('Prisma')
            ? 'database'
            : 'unexpected',
    method: req.method,
    path: resolveLogPath(req),
    statusCode,
    errorCode:
      err instanceof AppError
        ? err.code
        : err instanceof ZodError
          ? 'VALIDATION_ERROR'
          : 'INTERNAL_SERVER_ERROR',
  });
  if (err instanceof AppError) {
    res.status(err.statusCode).json({
      success: false,
      error: {
        code: err.code,
        message: err.message,
        ...(err.details ? { details: err.details } : {}),
        ...(err.code === 'PENDING_ORDER_LIMIT' && err.pendingOrders
          ? { pendingOrders: err.pendingOrders }
          : {}),
      },
    });
    return;
  }

  if (err instanceof ZodError) {
    res.status(400).json({
      success: false,
      error: {
        code: 'VALIDATION_ERROR',
        message: 'Dữ liệu đầu vào không hợp lệ.',
        details: err.issues.map((issue) => ({
          field: issue.path.join('.'),
          issue: issue.message,
        })),
      },
    });
    return;
  }

  res.status(500).json({
    success: false,
    error: {
      code: 'INTERNAL_SERVER_ERROR',
      message: 'Đã xảy ra lỗi hệ thống. Vui lòng thử lại sau.',
    },
  });
}
