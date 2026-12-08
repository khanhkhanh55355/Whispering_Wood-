'use client';
import { useCallback, useEffect, useState } from 'react';
import { AppError } from '@/lib/api/client';
/** The caller supplies a stable identity; late responses cannot replace newer data. */
export function useResource<T>(load: () => Promise<T>, key: string, enabled = true) {
  const [state, setState] = useState<{ key: string; data?: T; error?: Error }>({ key: '' });
  const [attempt, setAttempt] = useState(0);
  const retry = useCallback(() => setAttempt(n => n + 1), []);
  useEffect(() => {
    if (!enabled) return;
    let active = true;
    setState(previous => previous.key === key ? { key, data: previous.data } : { key });
    void load().then(data => { if (active) setState({ key, data }); }).catch(error => {
      if (active) setState({ key, error: error instanceof Error ? error : new AppError('UNKNOWN_ERROR', 'Không thể tải dữ liệu.') });
    });
    return () => { active = false; };
    // Identity includes every request parameter, without depending on inline function identity.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key, enabled, attempt]);
  const current = enabled && state.key === key ? state : { key };
  return { ...current, loading: enabled && !current.data && !current.error, retry };
}
