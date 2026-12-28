import type { Prisma } from '@prisma/client';
import { prisma } from '../../src/lib/prisma';

/**
 * Controlled test-only cleanup for append-only AuditLog fixtures.
 * Sets the transaction-local GUC checked by trg_audit_log_append_only.
 */
export async function cleanupAuditLogs(where: Prisma.AuditLogWhereInput): Promise<void> {
  await prisma.$transaction(async (tx) => {
    await tx.$executeRaw`SELECT set_config('whispering.allow_audit_delete', 'true', true)`;
    await tx.auditLog.deleteMany({ where });
  });
}
