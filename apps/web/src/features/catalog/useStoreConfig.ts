'use client';
import { useCallback, useEffect, useState } from 'react';
import type { StoreConfig } from '@/types/catalog.types';
import { catalogApi } from '@/lib/api/catalog.api';
import { AppError } from '@/lib/api/client';

const STORE_CONFIG_TTL_MS = 30_000;

let cachedConfig: StoreConfig | null = null;
let cachedAt = 0;
let inFlight: Promise<StoreConfig> | null = null;
const listeners = new Set<(config: StoreConfig | null) => void>();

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

async function fetchStoreConfig(force = false): Promise<StoreConfig> {
  if (!force) {
    const fresh = getFreshCache();
    if (fresh) return fresh;
    if (inFlight) return inFlight;
  }
  const request = catalogApi.config().then(result => {
    if (typeof window !== 'undefined') {
      cachedConfig = result.data;
      cachedAt = Date.now();
      notify(result.data);
    }
    return result.data;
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
