import { startMediaAndRestockJob } from './jobs/media-and-restock.job';
import { env } from './config/env';
import { createApp } from './app';
import { logger } from './lib/logger';
import { prisma } from './lib/prisma';
import { startReleaseExpiredOrdersJob } from './jobs/release-expired-orders.job';
import { startSupabaseKeepaliveJob } from './jobs/supabase-keepalive.job';
import { startPurgeDeletedAccountsJob } from './jobs/purge-deleted-accounts.job';

const stopMediaAndRestock = startMediaAndRestockJob();
const app = createApp();
const stopExpiry = startReleaseExpiredOrdersJob();
const stopKeepalive = startSupabaseKeepaliveJob();
const stopPurgeAccounts = startPurgeDeletedAccountsJob();

const server = app.listen(env.PORT, () => {
  if (
    env.NODE_ENV === 'production' &&
    !env.ORIGIN_VERIFY_SECRET &&
    env.ALLOW_UNVERIFIED_ORIGIN === 'true'
  ) {
    logger.warn('origin_verify_disabled_for_staging');
  }
  console.log(`Whispering API running on http://localhost:${env.PORT}`);
});
server.headersTimeout = 15000;
server.requestTimeout = 30000;
server.keepAliveTimeout = 65000;
server.maxHeadersCount = 64;

async function shutdown() {
  stopMediaAndRestock();
  stopExpiry();
  stopKeepalive();
  stopPurgeAccounts();
  server.close(async () => {
    await prisma.$disconnect();
    process.exit(0);
  });
}

process.on('SIGINT', shutdown);
process.on('SIGTERM', shutdown);
