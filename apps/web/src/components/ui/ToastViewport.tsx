'use client';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useCallback, useEffect, useRef, useState } from 'react';
import { Check, AlertTriangle, Info, X } from 'lucide-react';
import { useLocale } from '@/features/account/AppProviders';
import { TOAST_EVENT, type ToastPayload, type ToastTone } from '@/lib/toast';

interface ToastItem extends Required<Pick<ToastPayload, 'message' | 'tone' | 'durationMs'>> {
  id: number;
  actionLabel?: string;
  actionHref?: string;
  exiting?: boolean;
}

const DEFAULT_DURATION_MS = 3800;
const MAX_VISIBLE = 3;

export function ToastViewport() {
  const { t } = useLocale();
  const pathname = usePathname() || '/';
  const isErp = pathname.startsWith('/admin');
  const [items, setItems] = useState<ToastItem[]>([]);
  const nextId = useRef(1);
  const timers = useRef<Map<number, { timeout: ReturnType<typeof setTimeout>; remaining: number; startedAt: number }>>(new Map());

  const dismiss = useCallback((id: number) => {
    const entry = timers.current.get(id);
    if (entry) {
      clearTimeout(entry.timeout);
      timers.current.delete(id);
    }
    setItems(prev => prev.map(item => (item.id === id ? { ...item, exiting: true } : item)));
    window.setTimeout(() => {
      setItems(prev => prev.filter(item => item.id !== id));
    }, 180);
  }, []);

  const scheduleDismiss = useCallback(
    (id: number, durationMs: number) => {
      const existing = timers.current.get(id);
      if (existing) clearTimeout(existing.timeout);
      const startedAt = Date.now();
      const timeout = setTimeout(() => dismiss(id), durationMs);
      timers.current.set(id, { timeout, remaining: durationMs, startedAt });
    },
    [dismiss],
  );

  const pauseTimer = (id: number) => {
    const entry = timers.current.get(id);
    if (!entry) return;
    clearTimeout(entry.timeout);
    const elapsed = Date.now() - entry.startedAt;
    entry.remaining = Math.max(400, entry.remaining - elapsed);
  };

  const resumeTimer = (id: number) => {
    const entry = timers.current.get(id);
    if (!entry) return;
    scheduleDismiss(id, entry.remaining);
  };

  useEffect(() => {
    const onToast = (event: Event) => {
      const detail = (event as CustomEvent<ToastPayload>).detail;
      if (!detail?.message) return;
      const id = nextId.current++;
      const durationMs = detail.durationMs ?? DEFAULT_DURATION_MS;
      const tone: ToastTone = detail.tone ?? 'celestial';
      setItems(prev => {
        const active = prev.filter(item => !item.exiting);
        const trimmed = active.slice(-(MAX_VISIBLE - 1));
        return [
          ...trimmed,
          {
            id,
            message: detail.message,
            tone,
            durationMs,
            actionLabel: detail.actionLabel,
            actionHref: detail.actionHref,
          },
        ];
      });
      scheduleDismiss(id, durationMs);
    };
    window.addEventListener(TOAST_EVENT, onToast);
    const activeTimers = timers.current;
    return () => {
      window.removeEventListener(TOAST_EVENT, onToast);
      for (const entry of activeTimers.values()) clearTimeout(entry.timeout);
      activeTimers.clear();
    };
  }, [scheduleDismiss]);

  if (!items.length) return null;

  return (
    <div
      className="ww-toast-region"
      data-surface={isErp ? 'erp' : 'store'}
      aria-live="polite"
      aria-atomic="false"
    >
      {items.map(item => (
        <div
          key={item.id}
          className="ww-toast"
          data-tone={item.tone}
          data-exiting={item.exiting ? 'true' : undefined}
          style={{ '--toast-duration': `${item.durationMs}ms` } as React.CSSProperties}
          onMouseEnter={() => pauseTimer(item.id)}
          onMouseLeave={() => resumeTimer(item.id)}
          onFocusCapture={() => pauseTimer(item.id)}
          onBlurCapture={() => resumeTimer(item.id)}
        >
          <span className="ww-toast-icon" aria-hidden="true">
            {item.tone === 'error' ? (
              <AlertTriangle size={16} strokeWidth={1.6} />
            ) : item.tone === 'gold' || item.tone === 'rose' ? (
              <Info size={16} strokeWidth={1.6} />
            ) : (
              <Check size={16} strokeWidth={1.8} />
            )}
          </span>
          <div className="ww-toast-body">
            <p>{item.message}</p>
            {item.actionLabel && item.actionHref && (
              <Link className="ww-toast-action" href={item.actionHref} onClick={() => dismiss(item.id)}>
                {item.actionLabel} ↗
              </Link>
            )}
          </div>
          <button
            type="button"
            className="ww-toast-close"
            aria-label={t('close')}
            onClick={() => dismiss(item.id)}
          >
            <X size={15} aria-hidden="true" />
          </button>
          <span className="ww-toast-progress" aria-hidden="true" />
        </div>
      ))}
    </div>
  );
}
