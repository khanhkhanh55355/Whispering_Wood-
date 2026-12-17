import { AsyncLocalStorage } from 'node:async_hooks';

export class TtlLruCache {
  private entries = new Map<string, { expiresAt: number; promise: Promise<unknown> }>();
  constructor(
    private readonly max = 200,
    private readonly ttlMs = 30_000,
  ) {}
  get size() {
    return this.entries.size;
  }
  clear() {
    this.entries.clear();
  }
  async get<T>(key: string, load: () => Promise<T>): Promise<T> {
    const previous = this.entries.get(key);
    if (previous && previous.expiresAt > Date.now()) {
      this.entries.delete(key);
      this.entries.set(key, previous);
      return previous.promise as Promise<T>;
    }
    this.entries.delete(key);
    const entry = { expiresAt: Date.now() + this.ttlMs, promise: Promise.resolve().then(load) };
    this.entries.set(key, entry);
    while (this.entries.size > this.max) this.entries.delete(this.entries.keys().next().value!);
    try {
      return await entry.promise;
    } catch (error) {
      if (this.entries.get(key) === entry) this.entries.delete(key);
      throw error;
    }
  }
}
const catalogCache = new TtlLruCache();
export const cachedCatalog = <T>(key: string, load: () => Promise<T>) =>
  catalogCache.get(key, load);
export const invalidateCatalogCache = () => catalogCache.clear();
export const publicCatalogCacheControl = 'public, s-maxage=30, stale-while-revalidate=60';
const transactions = new AsyncLocalStorage<{ dirty: boolean }>();
export function catalogMutationCommitted() {
  const transaction = transactions.getStore();
  if (transaction) transaction.dirty = true;
  else invalidateCatalogCache();
}
export async function catalogTransaction<T>(operation: () => Promise<T>): Promise<T> {
  return transactions.run({ dirty: false }, async () => {
    const result = await operation();
    if (transactions.getStore()?.dirty) invalidateCatalogCache();
    return result;
  });
}
