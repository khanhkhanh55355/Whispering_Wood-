import { prisma } from '../lib/prisma';
import { logger } from '../lib/logger';
import { accountDeletionBlocker } from '../services/me.service';

export async function purgeScheduledAccountDeletions(now = new Date()) {
  await prisma.supportConversation.deleteMany({
    where: {
      type: 'LIVE_CHAT',
      createdAt: { lt: new Date(now.getTime() - 7 * 24 * 3600_000) },
      messages: { none: {} },
    },
  });
  await prisma.authToken.deleteMany({
    where: {
      createdAt: { lt: new Date(now.getTime() - 30 * 24 * 3600_000) },
      OR: [{ usedAt: { not: null } }, { expiresAt: { lt: now } }],
    },
  });
  const candidates = await prisma.user.findMany({
    where: { isDeleted: false, deletionScheduledAt: { lte: now } },
    select: { id: true },
    orderBy: { deletionScheduledAt: 'asc' },
    take: 100,
  });
  let purged = 0;
  for (const candidate of candidates) {
    const changed = await prisma.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT id FROM "User" WHERE id = ${candidate.id}::uuid FOR UPDATE`;
      const current = await tx.user.findUnique({ where: { id: candidate.id } });
      if (
        !current ||
        current.isDeleted ||
        !current.deletionScheduledAt ||
        current.deletionScheduledAt > now
      )
        return false;
      if (await accountDeletionBlocker(tx, current)) return false;
      await tx.user.update({
        where: { id: current.id },
        data: {
          email: `deleted-${current.id}@anonymized.invalid`,
          canonicalEmail: null,
          fullName: 'Tài khoản đã xóa',
          phone: null,
          birthday: null,
          googleId: null,
          passwordHash: null,
          totpSecretEnc: null,
          totpEnabledAt: null,
          totpLastUsedStep: null,
          emailVerifiedAt: null,
          isDeleted: true,
          deletedAt: now,
          deletionScheduledAt: null,
          tokenVersion: { increment: 1 },
        },
      });
      await tx.address.deleteMany({ where: { userId: current.id } });
      await tx.authToken.deleteMany({ where: { userId: current.id } });
      await tx.cartItem.deleteMany({ where: { userId: current.id } });
      await tx.auditLog.create({
        data: {
          action: 'ACCOUNT_DELETE_FINALIZED',
          entityType: 'User',
          entityId: current.id,
          reason: 'Hoàn tất ẩn danh tài khoản sau 7 ngày chờ xóa.',
        },
      });
      return true;
    });
    if (changed) purged++;
  }
  return purged;
}

export function startPurgeDeletedAccountsJob() {
  let running = false;
  const tick = async () => {
    if (running) return;
    running = true;
    try {
      await purgeScheduledAccountDeletions();
    } catch {
      logger.error('purge_deleted_accounts_failed');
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
