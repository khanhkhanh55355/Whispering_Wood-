import { prisma } from '../lib/prisma';
import { logger } from '../lib/logger';
export async function keepSupabaseAlive() {
  await prisma.$queryRaw`SELECT 1`;
}
export function startSupabaseKeepaliveJob() {
  const tick = async () => {
    try {
      await keepSupabaseAlive();
    } catch {
      logger.error('supabase_keepalive_failed');
    }
  };
  const timer = setInterval(() => {
    void tick();
  }, 86400000);
  timer.unref();
  void tick();
  return () => clearInterval(timer);
}
