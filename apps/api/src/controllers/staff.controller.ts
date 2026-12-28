import type { Request, Response, RequestHandler } from 'express';
import * as service from '../services/staff.service';
import { completeOrder } from '../services/loyalty.service';
import { AppError } from '../lib/errors';
import { prisma } from '../lib/prisma';
import {
  staffOrderQuery,
  staffInventoryQuery,
  staffProductQuery,
} from '../validators/staff.schema';
export const allowFields =
  (fields: string[]): RequestHandler =>
  (req, _res, next) => {
    if (req.body && Object.keys(req.body).some((key) => !fields.includes(key))) {
      next(
        new AppError(
          403,
          'STAFF_EDIT_FORBIDDEN_FIELD',
          'Staff chỉ được sửa thông tin giao nhận hoặc hồ sơ cơ bản.',
        ),
      );
      return;
    }
    next();
  };
export async function dashboard(_req: Request, res: Response) {
  res.json({ success: true, data: await service.dashboard() });
}
export async function orders(req: Request, res: Response) {
  res.json({ success: true, ...(await service.orders(staffOrderQuery.parse(req.query))) });
}
export async function exportOrders(req: Request, res: Response) {
  const query = staffOrderQuery.parse(req.query);
  const buffer = await service.exportOrdersCsv(query);
  await prisma.auditLog.create({
    data: {
      actorId: req.user!.id,
      actorRole: req.user!.role,
      action: 'ORDERS_EXPORTED',
      entityType: 'Order',
      entityId: 'export',
      afterJson: JSON.parse(JSON.stringify(query)),
    },
  });
  res.set('Content-Type', 'text/csv; charset=utf-8');
  res.set('Content-Disposition', 'attachment; filename="whispering-orders.csv"');
  res.send(buffer);
}
export async function bulkConfirm(req: Request, res: Response) {
  res.json({ success: true, data: await service.bulkConfirm(req.body.orderIds, req.user!) });
}
export async function order(req: Request, res: Response) {
  res.json({ success: true, data: await service.orderDetail(String(req.params.id)) });
}
export async function confirm(req: Request, res: Response) {
  res.json({ success: true, data: await service.confirm(String(req.params.id), req.user!) });
}
export async function pack(req: Request, res: Response) {
  res.json({ success: true, data: await service.pack(String(req.params.id), req.user!) });
}
export async function shippingInfo(req: Request, res: Response) {
  res.json({
    success: true,
    data: await service.shippingInfo(String(req.params.id), req.body, req.user!),
  });
}
export async function tracking(req: Request, res: Response) {
  res.json({
    success: true,
    data: await service.ship(String(req.params.id), req.user!, req.body.trackingCode),
  });
}
export async function dispatch(req: Request, res: Response) {
  res.json({ success: true, data: await service.ship(String(req.params.id), req.user!) });
}
export async function complete(req: Request, res: Response) {
  res.json({ success: true, data: await completeOrder(String(req.params.id), req.user!) });
}
export async function delayEta(req: Request, res: Response) {
  res.json({
    success: true,
    data: await service.delayEta(String(req.params.id), req.body, req.user!),
  });
}
export async function inventory(req: Request, res: Response) {
  res.json({ success: true, ...(await service.inventory(staffInventoryQuery.parse(req.query))) });
}
export async function products(req: Request, res: Response) {
  res.json({ success: true, ...(await service.products(staffProductQuery.parse(req.query))) });
}
export async function product(req: Request, res: Response) {
  res.json({ success: true, data: await service.productDetail(String(req.params.id)) });
}
export async function customer(req: Request, res: Response) {
  res.json({ success: true, data: await service.customer(String(req.params.id)) });
}
export async function updateCustomer(req: Request, res: Response) {
  res.json({
    success: true,
    data: await service.updateCustomer(String(req.params.id), req.body, req.user!),
  });
}
