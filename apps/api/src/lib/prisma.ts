import { PrismaClient } from '@prisma/client';
import { env } from '../config/env';

const globalForPrisma = globalThis as unknown as { prisma?: PrismaClient };

export const prisma =
  globalForPrisma.prisma ??
  new PrismaClient({
    // Prisma diagnostic output can contain full query arguments. Log sanitized context at the boundary.
    log: [],
  });

if (env.NODE_ENV !== 'production') {
  globalForPrisma.prisma = prisma;
}
