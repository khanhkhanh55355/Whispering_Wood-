import type { Order } from '@/types/orders.types';
export function isTicketWindowOpen(order: Pick<Order, 'completedAt' | 'status' | 'isTicketWindowOpen'>, now = Date.now()) {
  if (!order.isTicketWindowOpen) return false;
  if (order.completedAt) return Number.isFinite(Date.parse(order.completedAt)) && now <= Date.parse(order.completedAt) + 48 * 60 * 60 * 1000;
  return order.status !== 'COMPLETED';
}
