'use client';
import Script from 'next/script';
import { useCallback, useEffect, useRef, useState } from 'react';
import { useLocale } from '@/features/account/AppProviders';
import { getTurnstileSiteKey, setRuntimeTurnstileSiteKey, type TurnstileRequest } from '@/lib/turnstile';
import { Button } from './Button';
type TurnstileApi = { render: (element: HTMLElement, options: { sitekey: string; action: string; theme: string; language: string; callback: (token: string) => void; 'error-callback': () => void; 'expired-callback': () => void }) => string; remove: (id: string) => void };
declare global { interface Window { turnstile?: TurnstileApi } }
export function TurnstilePrompt({ siteKey }: { siteKey?: string }) {
  if (siteKey !== undefined) setRuntimeTurnstileSiteKey(siteKey);
  const { t, locale } = useLocale();
  const [request, setRequest] = useState<TurnstileRequest | null>(null);
  const pending = useRef<TurnstileRequest | null>(null);
  const dialog = useRef<HTMLDialogElement>(null);
  const target = useRef<HTMLDivElement>(null);
  const widget = useRef<string | null>(null);
  const finish = useCallback((token?: string) => {
    const active = pending.current; pending.current = null;
    if (widget.current && window.turnstile) window.turnstile.remove(widget.current);
    widget.current = null; dialog.current?.close(); setRequest(null);
    if (token) active?.resolve(token); else active?.reject(new Error('TURNSTILE_CANCELLED'));
  }, []);
  useEffect(() => {
    const listener = (event: Event) => {
      const next = (event as CustomEvent<TurnstileRequest>).detail;
      if (pending.current) { next.reject(new Error('TURNSTILE_BUSY')); return; }
      pending.current = next; setRequest(next);
    };
    window.addEventListener('ww:turnstile', listener);
    return () => { window.removeEventListener('ww:turnstile', listener); pending.current?.reject(new Error('TURNSTILE_CANCELLED')); };
  }, []);
  useEffect(() => {
    if (siteKey !== undefined) setRuntimeTurnstileSiteKey(siteKey);
  }, [siteKey]);
  const render = useCallback(() => {
    if (!request || !target.current || !window.turnstile || widget.current) return;
    widget.current = window.turnstile.render(target.current, { sitekey: getTurnstileSiteKey()!, action: request.action, theme: document.documentElement.dataset.theme === 'light' ? 'light' : 'dark', language: locale, callback: token => finish(token), 'error-callback': () => finish(), 'expired-callback': () => finish() });
  }, [request, locale, finish]);
  useEffect(() => {
    if (!request) return;
    dialog.current?.showModal(); render();
    const timeout = setTimeout(() => finish(), 120000);
    return () => clearTimeout(timeout);
  }, [request, render, finish]);
  if (!request) return null;
  return <dialog ref={dialog} className="ww-turnstile ww-stack" aria-labelledby="turnstile-title" onCancel={event => { event.preventDefault(); finish(); }}>
    <h2 id="turnstile-title">{t('turnstileTitle')}</h2>
    <Script src="https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit" onReady={render} onError={() => finish()} />
    <div ref={target} />
    <Button variant="secondary" onClick={() => finish()}>{t('close')}</Button>
  </dialog>;
}
