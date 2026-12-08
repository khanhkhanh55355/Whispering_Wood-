'use client';
import { useCallback, useEffect, useState } from 'react';
import type { StoreConfig } from '@/types/catalog.types';
import { catalogApi } from '@/lib/api/catalog.api';
import { AppError } from '@/lib/api/client';
export function useStoreConfig() {
  const [config, setConfig] = useState<StoreConfig | null>(null); const [error, setError] = useState<AppError | null>(null);
  const refresh = useCallback(async () => {
    try { setConfig((await catalogApi.config()).data); setError(null); }
    catch (cause) { if (cause instanceof AppError) setError(cause); }
  }, []);
  useEffect(() => { void refresh(); }, [refresh]);
  return { config, error, refresh };
}
