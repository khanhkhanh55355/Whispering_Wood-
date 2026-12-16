import type { Request, Response } from 'express';
import * as service from '../services/orders.service';
import { env } from '../config/env';
const cookieOptions = {
  httpOnly: true,
  secure: env.NODE_ENV === 'production',
  sameSite: 'lax' as const,
  path: '/',
};
export async function preview(req: Request, res: Response) {
  res.json({ success: true, data: await service.previewOrder(req.body, req.user) });
}
export async function create(req: Request, res: Response) {
  res.status(201).json({ success: true, data: await service.createOrder(req.body, req.user) });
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
      typeof req.query.contact === 'string' ? req.query.contact : undefined,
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
  res
    .status(201)
    .cookie('accessToken', data.accessToken, cookieOptions)
    .json({ success: true, data });
}
