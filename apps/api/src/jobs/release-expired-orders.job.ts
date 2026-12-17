import { prisma } from '../lib/prisma';
import { logger } from '../lib/logger';
import { lockOrder, releasePendingBenefits } from '../services/orders.service';
export async function releaseExpiredOrders(now = new Date()) {
  const cutoff = new Date(now.getTime() - 120_000);
  let released = 0;
  let processed = 0;
  while (processed < 1000) {
    const candidates = await prisma.order.findMany({
      where: { status: 'PENDING_PAYMENT', expiresAt: { lte: cutoff } },
      select: { id: true },
      orderBy: { expiresAt: 'asc' },
      take: Math.min(100, 1000 - processed),
    });
    if (!candidates.length) break;
    processed += candidates.length;
    for (const candidate of candidates) {
      const changed = await prisma.$transaction(async (tx) => {
        const order = await lockOrder(tx, candidate.id);
        if (order.status !== 'PENDING_PAYMENT' || order.expiresAt > cutoff) return false;
        await releasePendingBenefits(tx, order);
        await tx.order.update({ where: { id: order.id }, data: { status: 'CANCELLED_EXPIRED' } });
        return true;
      });
      if (changed) released++;
    }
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
