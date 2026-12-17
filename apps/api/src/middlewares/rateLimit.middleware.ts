import rateLimit from 'express-rate-limit';
import type { Request } from 'express';
import { isIP } from 'node:net';
import { env } from '../config/env';
export function requestClientIp(req: Request) {
  const forwarded = req.get('x-forwarded-for')?.split(',').at(-1)?.trim();
  if (env.CLIENT_IP_SOURCE === 'proxy' && forwarded && isIP(forwarded)) return forwarded;
  const realIp = req.get('x-real-ip');
  return env.CLIENT_IP_SOURCE === 'railway' && realIp && isIP(realIp)
    ? realIp
    : (req.ip ?? req.socket.remoteAddress ?? 'unknown');
}
const message = {
  success: false,
  error: { code: 'RATE_LIMIT_EXCEEDED', message: 'Thao tác quá nhanh. Vui lòng thử lại sau.' },
};
export const authRateLimit = rateLimit({
  windowMs: 15 * 60_000,
  limit: 10,
  standardHeaders: 'draft-7',
  legacyHeaders: false,
  message,
  keyGenerator: requestClientIp,
});
export const lookupRateLimit = rateLimit({
  windowMs: 5 * 60_000,
  limit: 10,
  standardHeaders: 'draft-7',
  legacyHeaders: false,
  message,
  keyGenerator: requestClientIp,
});
const customerKey = (req: Request) =>
  `${requestClientIp(req)}:${req.user?.id ?? req.get('x-guest-chat-token') ?? 'guest'}`;
export const chatRateLimit = rateLimit({
  windowMs: 60_000,
  limit: 20,
  standardHeaders: 'draft-7',
  legacyHeaders: false,
  message,
  keyGenerator: customerKey,
});
export const supportSessionRateLimit = rateLimit({
  windowMs: 5 * 60_000,
  limit: 10,
  standardHeaders: 'draft-7',
  legacyHeaders: false,
  message,
  keyGenerator: requestClientIp,
});
export const supportTicketRateLimit = rateLimit({
  windowMs: 5 * 60_000,
  limit: 10,
  standardHeaders: 'draft-7',
  legacyHeaders: false,
  message,
  keyGenerator: requestClientIp,
});
export const mediaSignRateLimit = rateLimit({
  windowMs: 60_000,
  limit: 20,
  standardHeaders: 'draft-7',
  legacyHeaders: false,
  message,
  keyGenerator: customerKey,
});

// Single replica only. The ingress must overwrite x-real-ip (Railway) or append one trusted XFF hop.
const limit = (count: number, windowMs = 60000) =>
  rateLimit({
    windowMs,
    limit: count,
    standardHeaders: 'draft-7',
    legacyHeaders: false,
    message,
    keyGenerator: requestClientIp,
  });
export const globalRateLimit = limit(600);
export const checkoutRateLimit = limit(20);
export const previewRateLimit = limit(60);
export const webhookRateLimit = limit(120);
export const reviewRateLimit = limit(5);
