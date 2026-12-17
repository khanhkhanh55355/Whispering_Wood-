import { randomUUID } from 'node:crypto';
import type { RequestHandler } from 'express';
import { env } from '../config/env';
import { AppError } from '../lib/errors';

export const requestId: RequestHandler = (_req, res, next) => {
  res.locals.requestId = randomUUID();
  res.setHeader('x-request-id', res.locals.requestId);
  next();
};
export const csrfProtection: RequestHandler = (req, _res, next) => {
  if (['GET', 'HEAD', 'OPTIONS'].includes(req.method)) return next();
  if (req.path === '/api/v1/webhooks/sepay') return next();
  const sessionEndpoint =
    /^\/api\/v1\/auth\/(login|google)$/.test(req.path) || /\/claim-account$/.test(req.path);
  if (!req.cookies?.accessToken && !sessionEndpoint) return next();
  let source = req.get('Origin');
  try {
    if (!source && req.get('Referer')) source = new URL(req.get('Referer')!).origin;
  } catch {
    /* Fail closed. */
  }
  if (!req.cookies?.accessToken && !source && !req.get('sec-fetch-site')) return next();
  if (
    !source ||
    !env.CORS_ORIGIN.split(',')
      .map((o) => o.trim())
      .includes(source)
  )
    return next(new AppError(403, 'CSRF_ORIGIN_REJECTED', 'Nguồn yêu cầu không hợp lệ.'));
  next();
};
