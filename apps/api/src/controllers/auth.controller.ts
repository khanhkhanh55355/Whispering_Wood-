import { logger } from '../lib/logger';
import type { Request, Response } from 'express';
import { getAdminOrigins } from '../config/env';
import { AppError } from '../lib/errors';
import * as service from '../services/auth.service';
import { cookieOptions, sessionCookieOptions } from '../lib/cookies';
import { resolveOptionalSession } from '../middlewares/auth.middleware';
import { requestClientIp } from '../middlewares/rateLimit.middleware';
import { extractRequestOrigin } from '../middlewares/security.middleware';

function assertOriginMatchesRole(req: Request, role: string) {
  const adminOrigins = getAdminOrigins();
  if (adminOrigins.length === 0) return;
  const source = extractRequestOrigin(req);
  if (!source) return;
  const fromAdminOrigin = adminOrigins.includes(source);
  if (role !== 'MEMBER' && !fromAdminOrigin) {
    throw new AppError(
      403,
      'AUTH_ADMIN_ORIGIN_REQUIRED',
      'Tài khoản này không được phép đăng nhập tại cổng này.',
    );
  }
  if (role === 'MEMBER' && fromAdminOrigin) {
    throw new AppError(403, 'AUTH_FORBIDDEN', 'Bạn không có quyền đăng nhập tại cổng quản trị.');
  }
}

function respondSession(res: Response, data: ReturnType<typeof service.session>) {
  res
    .cookie('accessToken', data.accessToken, sessionCookieOptions(data.accessToken))
    .json({ success: true, data: { user: data.user } });
}
export async function session(req: Request, res: Response) {
  const resolved = await resolveOptionalSession(req);
  if (resolved.clearCookie) res.clearCookie('accessToken', cookieOptions);
  res.json({ success: true, data: resolved.user ? service.publicUser(resolved.user) : null });
}
export async function register(req: Request, res: Response) {
  res.status(201).json({ success: true, data: await service.register(req.body) });
}
export async function login(req: Request, res: Response) {
  assertOriginMatchesRole(req, 'MEMBER');
  const sessionData = await service.login(req.body.email, req.body.password, {
    ip: requestClientIp(req),
    turnstileToken: req.get('x-turnstile-token'),
    portal: 'storefront',
  });
  respondSession(res, sessionData);
}
export async function adminLogin(req: Request, res: Response) {
  assertOriginMatchesRole(req, 'ADMIN');
  const sessionData = await service.login(req.body.email, req.body.password, {
    ip: requestClientIp(req),
    turnstileToken: req.get('x-turnstile-token'),
    totpCode: req.body.totpCode,
    recoveryCode: req.body.recoveryCode,
    portal: 'admin',
  });
  respondSession(res, sessionData);
}
export async function google(req: Request, res: Response) {
  assertOriginMatchesRole(req, 'MEMBER');
  const sessionData = await service.googleLogin(req.body.idToken);
  respondSession(res, sessionData);
}
export async function verifyEmail(req: Request, res: Response) {
  res.json({ success: true, data: await service.consumeToken(req.body.token, 'EMAIL_VERIFY') });
}
export async function forgotPassword(req: Request, res: Response) {
  // Acknowledge before account lookup/mail work so status and provider latency cannot enumerate email.
  void service.forgotPassword(req.body.email).catch(() => {
    logger.error('password_reset_failed', {
      requestId: res.locals.requestId,
      method: 'POST',
      path: '/api/v1/auth/forgot-password',
      statusCode: 200,
      errorCode: 'PASSWORD_RESET_FAILED',
      cause: 'background',
    });
  });
  res.json({
    success: true,
    data: { message: 'Nếu email tồn tại, hướng dẫn đặt lại mật khẩu sẽ được gửi.' },
  });
}
export async function resetPassword(req: Request, res: Response) {
  await service.consumeToken(req.body.token, 'PASSWORD_RESET', req.body.password);
  res.clearCookie('accessToken', cookieOptions).json({ success: true, data: null });
}
export async function changePassword(req: Request, res: Response) {
  assertOriginMatchesRole(req, req.user!.role);
  respondSession(
    res,
    await service.changePassword(req.user!, req.body.currentPassword, req.body.password),
  );
}
export async function logout(req: Request, res: Response) {
  await service.logout(req.user!);
  res.clearCookie('accessToken', cookieOptions).json({ success: true, data: null });
}
export async function setupTotp(req: Request, res: Response) {
  res.json({ success: true, data: await service.setupTotp(req.user!) });
}
export async function confirmTotp(req: Request, res: Response) {
  const result = await service.confirmTotp(req.user!, req.body.code);
  res
    .cookie('accessToken', result.accessToken, sessionCookieOptions(result.accessToken))
    .json({ success: true, data: { user: result.user, recoveryCodes: result.recoveryCodes } });
}
export async function regenerateRecoveryCodes(req: Request, res: Response) {
  const result = await service.regenerateRecoveryCodes(
    req.user!,
    req.body.currentPassword,
    req.body.code,
  );
  res
    .cookie('accessToken', result.accessToken, sessionCookieOptions(result.accessToken))
    .json({ success: true, data: { user: result.user, recoveryCodes: result.recoveryCodes } });
}
export async function disableTotp(req: Request, res: Response) {
  respondSession(
    res,
    await service.disableTotp(req.user!, req.body.currentPassword, req.body.code),
  );
}
