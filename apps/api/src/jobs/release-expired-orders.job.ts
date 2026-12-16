import { prisma } from '../lib/prisma';
import { logger } from '../lib/logger';
import { lockOrder, releasePendingBenefits } from '../services/orders.service';
export async function releaseExpiredOrders(now = new Date()) {
  const candidates = await prisma.order.findMany({
    where: { status: 'PENDING_PAYMENT', expiresAt: { lte: now } },
    select: { id: true },
    orderBy: { expiresAt: 'asc' },
    take: 100,
  });
  let released = 0;
  for (const candidate of candidates) {
    const changed = await prisma.$transaction(async (tx) => {
      const order = await lockOrder(tx, candidate.id);
      if (order.status !== 'PENDING_PAYMENT' || order.expiresAt > now) return false;
      await releasePendingBenefits(tx, order);
      await tx.order.update({ where: { id: order.id }, data: { status: 'CANCELLED_EXPIRED' } });
      return true;
    });
    if (changed) released++;
  }
  return released;
}
export function startReleaseExpiredOrdersJob() {
  let running = false;
  const tick = async () => {
    if (running) return;
    running = true;
    try {
      await releaseExpiredOrders();
    } catch {
      logger.error('release_expired_orders_failed');
    } finally {
      running = false;
    }
  };
  const timer = setInterval(() => {
    void tick();
  }, 60000);
  timer.unref();
  void tick();
  return () => clearInterval(timer);
}
