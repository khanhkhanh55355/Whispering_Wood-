import type { NextFunction, Request, Response } from 'express';
import { ZodError } from 'zod';
import { AppError } from '../lib/errors';
import { logger } from '../lib/logger';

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
  logger.error(req.path === '/api/v1/webhooks/sepay' ? 'sepay_request_failed' : 'request_failed', {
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
    path: req.route ? `${req.baseUrl}${req.route.path}` : '/unresolved',
    statusCode: err instanceof AppError ? err.statusCode : err instanceof ZodError ? 400 : 500,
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
