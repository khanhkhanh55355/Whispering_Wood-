'use client';
import { useCallback, useEffect, useState } from 'react';
import type { StoreConfig } from '@/types/catalog.types';
import { catalogApi } from '@/lib/api/catalog.api';
import { AppError } from '@/lib/api/client';

const STORE_CONFIG_TTL_MS = 30_000;
const TRANSIENT_RETRY_DELAYS_MS = [1200, 2500] as const;

let cachedConfig: StoreConfig | null = null;
let cachedAt = 0;
let inFlight: Promise<StoreConfig> | null = null;
const listeners = new Set<(config: StoreConfig | null) => void>();

function isTransientConfigError(cause: unknown): boolean {
  if (!(cause instanceof AppError)) return false;
  if (cause.code === 'STORE_PAUSED' || cause.code === 'MAINTENANCE_MODE') return false;
  return (
    cause.code === 'NETWORK_ERROR' ||
    cause.status === 502 ||
    cause.status === 503 ||
    cause.status === 504
  );
}

function waitMs(ms: number): Promise<void> {
  if (ms <= 0) return Promise.resolve();
  return new Promise(resolve => setTimeout(resolve, ms));
}

function getFreshCache(): StoreConfig | null {
  if (typeof window === 'undefined' || !cachedConfig) return null;
  return Date.now() - cachedAt < STORE_CONFIG_TTL_MS ? cachedConfig : null;
}

function notify(config: StoreConfig | null) {
  for (const listener of listeners) listener(config);
}

export function invalidateStoreConfig() {
  cachedConfig = null;
  cachedAt = 0;
  notify(null);
}

async function loadStoreConfigWithRetry(retryDelaysMs: readonly number[]): Promise<StoreConfig> {
  for (let attempt = 0; ; attempt += 1) {
    try {
      const result = await catalogApi.config({ quiet: true });
      return result.data;
    } catch (cause) {
      if (attempt >= retryDelaysMs.length || !isTransientConfigError(cause)) throw cause;
      await waitMs(retryDelaysMs[attempt]!);
    }
  }
}

export async function fetchStoreConfig(
  force = false,
  retryDelaysMs: readonly number[] = TRANSIENT_RETRY_DELAYS_MS,
): Promise<StoreConfig> {
  if (!force) {
    const fresh = getFreshCache();
    if (fresh) return fresh;
    if (inFlight) return inFlight;
  }
  const request = loadStoreConfigWithRetry(retryDelaysMs).then(data => {
    if (typeof window !== 'undefined') {
      cachedConfig = data;
      cachedAt = Date.now();
      notify(data);
    }
    return data;
  }).finally(() => {
    if (inFlight === request) inFlight = null;
  });
  inFlight = request;
  return request;
}

export function useStoreConfig(initialConfig?: StoreConfig | null) {
  // Use optional SSR-provided initialConfig identically on server and initial client render;
  // otherwise hydrate from the in-memory client cache inside useEffect after mount.
  const [config, setConfig] = useState<StoreConfig | null>(() => initialConfig ?? null);
  const [error, setError] = useState<AppError | null>(null);

  const load = useCallback(async (force = false) => {
    try {
      const data = await fetchStoreConfig(force);
      setConfig(data);
      setError(null);
    } catch (cause) {
      if (cause instanceof AppError) setError(cause);
    }
  }, []);

  const refresh = useCallback(() => load(true), [load]);

  useEffect(() => {
    const fresh = getFreshCache();
    if (fresh) {
      setConfig(fresh);
      setError(null);
    }
    const onUpdate = (next: StoreConfig | null) => {
      if (next) {
        setConfig(next);
        setError(null);
      }
    };
    listeners.add(onUpdate);
    if (!fresh) void load(false);
    return () => {
      listeners.delete(onUpdate);
    };
  }, [load]);

  return { config, error, refresh };
}
