import type { Request, Response } from 'express';
import * as service from '../services/me.service';
import { publicUser } from '../services/auth.service';
import { paginationSchema, wishlistQuerySchema } from '../validators/auth.schema';
import { cookieOptions } from '../lib/cookies';
export function profile(req: Request, res: Response) {
  res.json({ success: true, data: publicUser(req.user!) });
}
export async function updateProfile(req: Request, res: Response) {
  res.json({ success: true, data: await service.updateProfile(req.user!.id, req.body) });
}
export async function deleteAccount(req: Request, res: Response) {
  const data = await service.deleteAccount(req.user!, req.body.password, req.body.googleIdToken);
  res.clearCookie('accessToken', cookieOptions).json({ success: true, data });
}
export async function addresses(req: Request, res: Response) {
  res.json({ success: true, data: await service.listAddresses(req.user!.id) });
}
export async function createAddress(req: Request, res: Response) {
  res.status(201).json({ success: true, data: await service.saveAddress(req.user!.id, req.body) });
}
export async function editAddress(req: Request, res: Response) {
  res.json({
    success: true,
    data: await service.editAddress(req.user!.id, String(req.params.id), req.body),
  });
}
export async function removeAddress(req: Request, res: Response) {
  await service.removeAddress(req.user!.id, String(req.params.id));
  res.json({ success: true, data: null });
}
export async function orders(req: Request, res: Response) {
  res.json({
    success: true,
    ...(await service.listMyOrders(req.user!.id, paginationSchema.parse(req.query))),
  });
}
export async function points(req: Request, res: Response) {
  res.json({
    success: true,
    data: await service.myPoints(req.user!.id, paginationSchema.parse(req.query)),
  });
}
export async function wishlist(req: Request, res: Response) {
  res.json({
    success: true,
    data: await service.listWishlist(req.user!.id, wishlistQuerySchema.parse(req.query).locale),
  });
}
export async function addWishlist(req: Request, res: Response) {
  res
    .status(201)
    .json({ success: true, data: await service.addWishlist(req.user!.id, req.body.productId) });
}
export async function removeWishlist(req: Request, res: Response) {
  await service.removeWishlist(req.user!.id, String(req.params.id));
  res.json({ success: true, data: null });
}
