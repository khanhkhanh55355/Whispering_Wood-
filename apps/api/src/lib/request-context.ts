import { AsyncLocalStorage } from 'node:async_hooks';

export interface RequestContextStore {
  requestId: string;
  getIp: () => string | null;
}

const storage = new AsyncLocalStorage<RequestContextStore>();

export function runWithRequestContext<T>(store: RequestContextStore, fn: () => T): T {
  return storage.run(store, fn);
}

export function getCurrentRequestId(): string | undefined {
  return storage.getStore()?.requestId;
}

export function getCurrentRequestIp(): string | null {
  const ip = storage.getStore()?.getIp();
  return ip && ip !== 'unknown' ? ip : null;
}
