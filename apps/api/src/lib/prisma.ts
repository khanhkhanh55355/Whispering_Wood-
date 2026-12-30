import { catalogMutationCommitted, catalogTransaction } from './cache';
import { PrismaClient } from '@prisma/client';
import { env } from '../config/env';
import { getCurrentRequestIp } from './request-context';

const globalForPrisma = globalThis as unknown as { prisma?: PrismaClient };

const base = globalForPrisma.prisma ?? new PrismaClient({ log: [] });
if (env.NODE_ENV !== 'production') globalForPrisma.prisma = base;
const models = new Set([
  'Product',
  'ProductVariant',
  'ProductMedia',
  'ProductTranslation',
  'ProductTag',
  'Studio',
  'Category',
  'Tag',
  'Combo',
  'ComboItem',
  'Banner',
  'ShopPost',
  'ShopPostTranslation',
  'StudioCertificate',
  'PolicyPage',
  'PolicyTranslation',
  'StoreSetting',
  'Review',
]);
const writes = new Set([
  'create',
  'createMany',
  'createManyAndReturn',
  'update',
  'updateMany',
  'updateManyAndReturn',
  'upsert',
  'delete',
  'deleteMany',
]);
const client = base.$extends({
  query: {
    $allModels: {
      async $allOperations({ model, operation, args, query }) {
        if (model === 'AuditLog' && (operation === 'create' || operation === 'createMany')) {
          const ip = getCurrentRequestIp();
          if (ip && args && typeof args === 'object' && 'data' in args) {
            const payload = (args as { data?: unknown }).data;
            if (Array.isArray(payload)) {
              for (const row of payload) {
                if (
                  row &&
                  typeof row === 'object' &&
                  (row as Record<string, unknown>).ipAddress === undefined
                )
                  (row as Record<string, unknown>).ipAddress = ip;
              }
            } else if (
              payload &&
              typeof payload === 'object' &&
              (payload as Record<string, unknown>).ipAddress === undefined
            ) {
              (payload as Record<string, unknown>).ipAddress = ip;
            }
          }
        }
        const result = await query(args);
        if (models.has(model) && writes.has(operation)) catalogMutationCommitted();
        return result;
      },
    },
  },
});
// Query hooks within interactive/batch transactions only mark dirtiness. Evict after commit,
// so a read between UPDATE and COMMIT cannot repopulate the cache with the old snapshot.
const execute = client.$transaction.bind(client) as (...args: unknown[]) => Promise<unknown>;
const transaction = ((...args: unknown[]) =>
  catalogTransaction(() => execute(...args))) as typeof client.$transaction;
// This extension changes query execution only, not model/result types. Keep the generated
// base client contract so TransactionClient helpers retain their existing signatures.
export const prisma: PrismaClient = new Proxy(client, {
  get(target, key, receiver) {
    return key === '$transaction' ? transaction : Reflect.get(target, key, receiver);
  },
}) as unknown as PrismaClient;
