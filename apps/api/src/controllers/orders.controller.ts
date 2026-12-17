import type { Request, Response } from 'express';
import * as service from '../services/orders.service';
import { requestClientIp } from '../middlewares/rateLimit.middleware';
import { sessionCookieOptions } from '../lib/cookies';
export async function preview(req: Request, res: Response) {
  res.json({ success: true, data: await service.previewOrder(req.body, req.user) });
}
export async function create(req: Request, res: Response) {
  res.status(201).json({
    success: true,
    data: await service.createOrder(req.body, req.user, {
      ip: requestClientIp(req),
      key: req.get('Idempotency-Key'),
      turnstileToken: req.get('x-turnstile-token'),
      turnstileVerified: Boolean(res.locals.turnstileVerified?.checkout),
      guestOrderToken: req.get('x-guest-order-token'),
    }),
  });
}
export async function lookup(req: Request, res: Response) {
  res.json({
    success: true,
    data: await service.lookupOrder(req.body.orderCode, req.body.contact),
  });
}
export async function detail(req: Request, res: Response) {
  res.json({
    success: true,
    data: await service.getOrder(
      String(req.params.orderCode),
      req.user,
      req.get('x-guest-order-token'),
    ),
  });
}
export async function cancel(req: Request, res: Response) {
  res.json({
    success: true,
    data: await service.selfCancel(
      String(req.params.orderCode),
      req.user,
      req.body.contact,
      req.get('x-guest-order-token') ?? req.body.guestOrderToken,
    ),
  });
}
export async function claimAccount(req: Request, res: Response) {
  const data = await service.claimGuestOrderAccount(
    String(req.params.orderCode),
    req.body.password,
    req.get('x-guest-order-token') ?? req.body.guestOrderToken,
  );
  const { accessToken, ...publicData } = data;
  res
    .status(201)
    .cookie('accessToken', accessToken, sessionCookieOptions(accessToken))
    .json({ success: true, data: publicData });
}
