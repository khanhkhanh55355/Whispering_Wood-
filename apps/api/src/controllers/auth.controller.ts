import type { Request, Response } from 'express';
import * as service from '../services/auth.service';
import { env } from '../config/env';
const cookieOptions = {
  httpOnly: true,
  secure: env.NODE_ENV === 'production',
  sameSite: 'lax' as const,
  path: '/',
};
function respondSession(res: Response, data: ReturnType<typeof service.session>) {
  res.cookie('accessToken', data.accessToken, cookieOptions).json({ success: true, data });
}
export async function register(req: Request, res: Response) {
  res.status(201).json({ success: true, data: await service.register(req.body) });
}
export async function login(req: Request, res: Response) {
  respondSession(res, await service.login(req.body.email, req.body.password));
}
export async function google(req: Request, res: Response) {
  respondSession(res, await service.googleLogin(req.body.idToken));
}
export async function verifyEmail(req: Request, res: Response) {
  res.json({ success: true, data: await service.consumeToken(req.body.token, 'EMAIL_VERIFY') });
}
export async function forgotPassword(req: Request, res: Response) {
  await service.forgotPassword(req.body.email);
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
  respondSession(
    res,
    await service.changePassword(req.user!, req.body.currentPassword, req.body.password),
  );
}
export async function logout(req: Request, res: Response) {
  await service.logout(req.user!);
  res.clearCookie('accessToken', cookieOptions).json({ success: true, data: null });
}
