import { randomUUID, timingSafeEqual } from 'node:crypto';
import type { Request, RequestHandler } from 'express';
import { env, getAdminOrigins, getAllowedOrigins } from '../config/env';
import { AppError } from '../lib/errors';
import { runWithRequestContext } from '../lib/request-context';
import { requestClientIp } from './rateLimit.middleware';

export const requestId: RequestHandler = (req, res, next) => {
  const id = randomUUID();
  res.locals.requestId = id;
  res.setHeader('x-request-id', id);
  runWithRequestContext({ requestId: id, getIp: () => requestClientIp(req) }, () => next());
};
export function extractRequestOrigin(req: Request): string | undefined {
  let source = req.get('Origin');
  try {
    if (!source && req.get('Referer')) source = new URL(req.get('Referer')!).origin;
  } catch {
    /* Fail closed. */
  }
  return source;
}

export const csrfProtection: RequestHandler = (req, _res, next) => {
  if (['GET', 'HEAD', 'OPTIONS'].includes(req.method)) return next();
  if (req.path === '/api/v1/webhooks/sepay') return next();
  if (req.get('sec-fetch-site') === 'cross-site')
    return next(new AppError(403, 'CSRF_ORIGIN_REJECTED', 'Nguồn yêu cầu không hợp lệ.'));
  const sessionEndpoint =
    /^\/api\/v1\/auth\/((?:admin\/)?login|google)$/.test(req.path) ||
    /\/claim-account$/.test(req.path);
  if (!req.cookies?.accessToken && !sessionEndpoint) return next();
  const source = extractRequestOrigin(req);
  if (!req.cookies?.accessToken && !source && !req.get('sec-fetch-site')) return next();
  if (!source || !getAllowedOrigins().includes(source))
    return next(new AppError(403, 'CSRF_ORIGIN_REJECTED', 'Nguồn yêu cầu không hợp lệ.'));
  next();
};

export const adminOriginGuard: RequestHandler = (req, _res, next) => {
  if (req.method === 'OPTIONS') return next();
  if (!/^\/api\/v1\/(admin|staff|auth\/admin)(?:\/|$)/i.test(req.path)) return next();
  const adminOrigins = getAdminOrigins();
  if (adminOrigins.length === 0) return next();
  if (req.get('sec-fetch-site') === 'cross-site')
    return next(new AppError(403, 'ADMIN_ORIGIN_REJECTED', 'Nguồn yêu cầu quản trị không hợp lệ.'));
  const source = extractRequestOrigin(req);
  if (source) {
    if (!adminOrigins.includes(source)) {
      return next(
        new AppError(403, 'ADMIN_ORIGIN_REJECTED', 'Nguồn yêu cầu quản trị không hợp lệ.'),
      );
    }
    return next();
  }
  const browserHint = req.get('sec-fetch-mode');
  if (browserHint && req.get('sec-fetch-site') !== 'same-origin') {
    return next(new AppError(403, 'ADMIN_ORIGIN_REJECTED', 'Nguồn yêu cầu quản trị không hợp lệ.'));
  }
  next();
};

export const originVerify: RequestHandler = (req, _res, next) => {
  if (env.ORIGIN_VERIFY_SECRET) {
    const actual = Buffer.from(req.get('x-origin-verify') ?? '');
    const expected = Buffer.from(env.ORIGIN_VERIFY_SECRET);
    if (actual.length === expected.length && timingSafeEqual(actual, expected)) {
      req.originVerified = true;
      return next();
    }
  }
  if (
    env.NODE_ENV !== 'production' ||
    !env.ORIGIN_VERIFY_SECRET ||
    ['/api/v1/health', '/api/v1/webhooks/sepay'].includes(req.path)
  )
    return next();
  return next(new AppError(403, 'ORIGIN_VERIFY_REJECTED', 'Nguồn yêu cầu không hợp lệ.'));
};

function sanitizeInput(value: unknown, depth = 0): unknown {
  if (typeof value === 'string') {
    if (value.includes('\u0000'))
      throw new AppError(400, 'INPUT_NULL_BYTE', 'Dữ liệu chứa ký tự không hợp lệ.');
    return value.replace(/[\u202A-\u202E\u2066-\u2069]/g, '');
  }
  if (value === null || typeof value !== 'object') return value;
  // Root object/array is level 1; scalar leaves do not add a JSON level.
  if (depth >= 10)
    throw new AppError(400, 'JSON_DEPTH_EXCEEDED', 'Dữ liệu vượt quá độ sâu cho phép.');
  if (Array.isArray(value)) return value.map((item) => sanitizeInput(item, depth + 1));
  const entries = Object.entries(value).map(
    ([key, item]) => [sanitizeInput(key) as string, sanitizeInput(item, depth + 1)] as const,
  );
  if (new Set(entries.map(([key]) => key)).size !== entries.length)
    throw new AppError(400, 'INPUT_KEY_COLLISION', 'Tên trường dữ liệu bị trùng.');
  return Object.fromEntries(entries);
}

export const inputSanitizer: RequestHandler = (req, _res, next) => {
  try {
    const body = sanitizeInput(req.body);
    const query = sanitizeInput(req.query);
    req.body = body;
    // Express 4 has a writable query, while Express 5 exposes a getter.
    Object.defineProperty(req, 'query', { value: query, writable: true, configurable: true });
    next();
  } catch (error) {
    next(error);
  }
};

export const noStorePii: RequestHandler = (req, res, next) => {
  if (/^\/api\/v1\/(me|orders|cart|auth|support|staff|admin)(?:\/|$)/i.test(req.path))
    res.setHeader('Cache-Control', 'no-store, private');
  next();
};
