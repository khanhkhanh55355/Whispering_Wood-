'use client';
import Script from 'next/script';
import { useCallback, useEffect, useRef, useState } from 'react';
import { useLocale } from '@/features/account/AppProviders';
import { getTurnstileSiteKey, setRuntimeTurnstileSiteKey, type TurnstileRequest } from '@/lib/turnstile';
import { Button } from './Button';
type TurnstileOptions = {
  sitekey: string;
  action: string;
  theme: string;
  language: string;
  appearance?: 'always' | 'execute' | 'interaction-only';
  callback: (token: string) => void;
  'before-interactive-callback'?: () => void;
  'after-interactive-callback'?: () => void;
  'error-callback': () => void;
  'expired-callback': () => void;
  'unsupported-callback'?: () => void;
};
type TurnstileApi = { render: (element: HTMLElement, options: TurnstileOptions) => string; remove: (id: string) => void };
declare global { interface Window { turnstile?: TurnstileApi } }
export function TurnstilePrompt({ siteKey }: { siteKey?: string }) {
  if (siteKey !== undefined) setRuntimeTurnstileSiteKey(siteKey);
  const { t, locale } = useLocale();
  const [request, setRequest] = useState<TurnstileRequest | null>(null);
  const [interactive, setInteractive] = useState(false);
  const pending = useRef<TurnstileRequest | null>(null);
  const dialog = useRef<HTMLDialogElement>(null);
  const target = useRef<HTMLDivElement>(null);
  const widget = useRef<string | null>(null);
  const finish = useCallback((token?: string) => {
    const active = pending.current; pending.current = null;
    if (widget.current && window.turnstile) window.turnstile.remove(widget.current);
    widget.current = null;
    const el = dialog.current;
    if (el && document.activeElement instanceof HTMLElement && el.contains(document.activeElement)) {
      document.activeElement.blur();
    }
    if (el?.open) el.close();
    setInteractive(false);
    setRequest(null);
    if (token) active?.resolve(token); else active?.reject(new Error('TURNSTILE_CANCELLED'));
  }, []);
  useEffect(() => {
    const listener = (event: Event) => {
      const next = (event as CustomEvent<TurnstileRequest>).detail;
      if (pending.current) { next.reject(new Error('TURNSTILE_BUSY')); return; }
      pending.current = next;
      setInteractive(false);
      setRequest(next);
    };
    window.addEventListener('ww:turnstile', listener);
    return () => { window.removeEventListener('ww:turnstile', listener); pending.current?.reject(new Error('TURNSTILE_CANCELLED')); };
  }, []);
  useEffect(() => {
    if (siteKey !== undefined) setRuntimeTurnstileSiteKey(siteKey);
  }, [siteKey]);
  const render = useCallback(() => {
    if (!request || !target.current || !window.turnstile || widget.current) return;
    widget.current = window.turnstile.render(target.current, {
      sitekey: getTurnstileSiteKey() ?? '',
      action: request.action,
      theme: document.documentElement.dataset.theme === 'light' ? 'light' : 'dark',
      language: locale,
      appearance: 'interaction-only',
      callback: token => finish(token),
      'before-interactive-callback': () => setInteractive(true),
      'after-interactive-callback': () => setInteractive(false),
      'error-callback': () => finish(),
      'expired-callback': () => finish(),
      'unsupported-callback': () => finish(),
    });
  }, [request, locale, finish]);
  const renderRef = useRef(render);
  renderRef.current = render;
  useEffect(() => {
    const el = dialog.current;
    if (!request || !el) return;
    if (interactive) {
      if (el.open && !el.matches(':modal')) el.close();
      if (!el.open) el.showModal();
    } else if (el.matches(':modal')) {
      el.close();
      el.setAttribute('open', '');
    } else if (!el.open) {
      el.setAttribute('open', '');
    }
  }, [request, interactive]);
  useEffect(() => {
    if (!request) return;
    render();
  }, [request, render]);
  useEffect(() => {
    if (!request) return;
    const timeout = setTimeout(() => finish(), interactive ? 120000 : 30000);
    return () => clearTimeout(timeout);
  }, [request, interactive, finish]);
  const shouldLoadScript = Boolean(siteKey?.trim() || getTurnstileSiteKey() || request);
  return (
    <>
      {shouldLoadScript && (
        <Script
          src="https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit"
          strategy="afterInteractive"
          onReady={() => renderRef.current()}
          onError={() => { if (pending.current) finish(); }}
        />
      )}
      {request && (
        <dialog
          ref={dialog}
          data-interactive={interactive ? 'true' : 'false'}
          className="ww-turnstile ww-stack"
          aria-labelledby="turnstile-title"
          onCancel={event => { event.preventDefault(); finish(); }}
        >
          <h2 id="turnstile-title">{t('turnstileTitle')}</h2>
          <div ref={target} className="ww-turnstile-slot" />
          <Button variant="secondary" onClick={() => finish()}>{t('close')}</Button>
        </dialog>
      )}
    </>
  );
}
