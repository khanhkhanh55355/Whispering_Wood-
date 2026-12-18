import { cleanupPendingCloudinaryAssets } from '../integrations/cloudinary.adapter';
import { enqueueBackInStock } from '../services/catalog.service';
import { prisma } from '../lib/prisma';
import { logger } from '../lib/logger';

export async function runMediaAndRestockMaintenance() {
  const waiting = await prisma.backInStockSubscription.findMany({
    where: {
      notifiedAt: null,
      variant: {
        stockQuantity: { gt: 0 },
        isActive: true,
        isPreOrder: false,
        product: { isPublished: true },
      },
    },
    distinct: ['variantId'],
    select: { variantId: true },
  });
  enqueueBackInStock(waiting.map((s) => s.variantId));
  return cleanupPendingCloudinaryAssets();
}
export function startMediaAndRestockJob() {
  let running = false;
  const tick = async () => {
    if (running) return;
    running = true;
    try {
      await runMediaAndRestockMaintenance();
    } catch {
      logger.error('media_restock_maintenance_failed');
    } finally {
      running = false;
    }
  };
  const timer = setInterval(() => {
    void tick();
  }, 3600_000);
  timer.unref();
  void tick();
  return () => clearInterval(timer);
}
