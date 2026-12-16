import type { Request, Response } from 'express';
import * as cart from '../services/cart.service';
import { previewOrder } from '../services/orders.service';
export async function read(req: Request, res: Response) {
  res.json({ success: true, data: await cart.readCart(req.user!.id) });
}
export async function write(req: Request, res: Response) {
  res.json({ success: true, data: await cart.writeCart(req.user!, req.body.items) });
}
export async function patch(req: Request, res: Response) {
  res.json({
    success: true,
    data: await cart.patchCart(req.user!, req.body.id, req.body.quantity),
  });
}
export async function remove(req: Request, res: Response) {
  res.json({ success: true, data: await cart.deleteCart(req.user!, req.body.id) });
}
export async function validateCart(req: Request, res: Response) {
  res.json({ success: true, data: await previewOrder(req.body, req.user) });
}
