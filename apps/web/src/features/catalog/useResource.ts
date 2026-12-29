'use client';
import { useCallback, useEffect, useRef, useState } from 'react';
import { AppError } from '@/lib/api/client';

export interface ResourceOptions<T = unknown> {
  /** Keep the previously resolved data visible while a new key loads (for filter/pagination). */
  keepPreviousData?: boolean;
  /** Public server-rendered data for this identity; revalidated on mount unless skipInitialFetch is set. */
  initialData?: T;
  /** Skip the redundant immediate client fetch when SSR already provided fresh initialData for the initial key. */
  skipInitialFetch?: boolean;
}

/** The caller supplies a stable identity; late responses cannot replace newer data. */
export function useResource<T>(load: () => Promise<T>, key: string, enabled = true, options?: ResourceOptions<T>) {
  const keepPrevious = !!options?.keepPreviousData;
  const skipInitialFetch = !!options?.skipInitialFetch;
  const initialKeyRef = useRef(key);
  const skippedInitialRef = useRef(false);
  const [state, setState] = useState<{ key: string; data?: T; error?: Error }>(() => ({ key, data: options?.initialData }));
  const [attempt, setAttempt] = useState(0);
  const retry = useCallback(() => setAttempt(n => n + 1), []);

  useEffect(() => {
    if (!enabled) return;
    if (
      skipInitialFetch &&
      !skippedInitialRef.current &&
      attempt === 0 &&
      key === initialKeyRef.current &&
      options?.initialData !== undefined
    ) {
      skippedInitialRef.current = true;
      return;
    }
    let active = true;
    setState(previous => {
      if (previous.key === key) return { key, data: previous.data };
      if (keepPrevious && previous.data !== undefined) return { key: previous.key, data: previous.data };
      return { key };
    });
    void load()
      .then(data => {
        if (active) setState({ key, data });
      })
      .catch(error => {
        if (active) setState({ key, error: error instanceof Error ? error : new AppError('UNKNOWN_ERROR', 'Không thể tải dữ liệu.') });
      });
    return () => {
      active = false;
    };
    // Identity includes every request parameter, without depending on inline function identity.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key, enabled, attempt, keepPrevious]);

  const sameKey = state.key === key;
  const current = !enabled
    ? { key }
    : sameKey
      ? state
      : keepPrevious && state.data !== undefined
        ? { key: state.key, data: state.data }
        : { key };
  const loading = enabled && current.data === undefined && !current.error;
  const fetching = enabled && !sameKey && current.data !== undefined && !current.error;
  return { data: current.data, error: current.error, loading, fetching, retry };
}
