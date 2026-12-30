'use client';
import { useCallback, useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { Check, Copy } from 'lucide-react';
import type { OrderDetail } from '@/types/orders.types';
import { ordersApi } from '@/lib/api/orders.api';
import { AppError } from '@/lib/api/client';
import { useAccount, useLocale } from '@/features/account/AppProviders';
import { useStoreConfig } from '@/features/catalog/useStoreConfig';
import { formatMoney } from '@/lib/format';
import { copyToClipboard, emitToast } from '@/lib/toast';
import { CountdownTimer } from './CountdownTimer';
import { Button } from '@/components/ui/Button';
import { Input } from '@/components/ui/Input';
import { forgetPendingPayment } from '@/features/checkout/pendingPaymentStorage';

function isStrongPassword(value: string) {
  return value.length >= 8 && /[A-Z]/.test(value) && /[a-z]/.test(value) && /[0-9]/.test(value) && new TextEncoder().encode(value).length <= 72;
}

export function SepayQrPanel({
  initial,
  allowCancel = false,
  onCancelled,
}: {
  initial: OrderDetail;
  allowCancel?: boolean;
  onCancelled?: () => void;
}) {
  const [order, setOrder] = useState(initial);
  const [expired, setExpired] = useState(false);
  const [error, setError] = useState<Error | null>(null);
  const [copied, setCopied] = useState(false);
  const [cancelling, setCancelling] = useState(false);
  const [secondsLeft, setSecondsLeft] = useState<number | null>(null);
  const [claimPassword, setClaimPassword] = useState('');
  const [claimBusy, setClaimBusy] = useState(false);
  const [claimError, setClaimError] = useState<Error | null>(null);
  const [claimed, setClaimed] = useState(false);
  const initialTotalSeconds = useRef<number | null>(null);
  const { user, refresh: refreshAccount } = useAccount();
  const { t, locale, errorText } = useLocale();
  const { config } = useStoreConfig();

  const expire = useCallback(() => {
    setExpired(true);
    forgetPendingPayment(initial.orderCode);
  }, [initial.orderCode]);
  const handleTick = useCallback((left: number) => {
    if (initialTotalSeconds.current === null && left > 0) {
      initialTotalSeconds.current = Math.max(left, 600);
    }
    setSecondsLeft(left);
  }, []);

  useEffect(() => {
    let active = true;
    let timer: ReturnType<typeof setTimeout>;
    async function poll() {
      let delay = 4000;
      try {
        if (!document.hidden) {
          const next = (await ordersApi.detail(initial.orderCode, initial.guestOrderToken ?? undefined)).data;
          if (!active) return;
          setOrder(next);
          setError(null);
          if (next.status !== 'PENDING_PAYMENT') {
            forgetPendingPayment(next.orderCode);
            return;
          }
        }
      } catch (cause) {
        if (!active) return;
        setError(cause as Error);
        if (cause instanceof AppError) {
          if (cause.status === 401 || cause.status === 403 || cause.status === 404) return;
          delay = Math.max(4000, (cause.retryAfter ?? 4) * 1000);
        }
      }
      if (active) timer = setTimeout(poll, delay);
    }
    if (order.status === 'PENDING_PAYMENT') void poll();
    return () => {
      active = false;
      clearTimeout(timer);
    };
    // The initial order identity owns this polling session. Cleanup also cancels late results.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [initial.orderCode, initial.guestOrderToken]);

  const paid = order.paymentStatus === 'PAID' || !!order.paidAt;
  const totalSec = initialTotalSeconds.current ?? 600;
  const progressPct = secondsLeft === null ? 100 : Math.max(0, Math.min(100, (secondsLeft / Math.max(1, totalSec)) * 100));
  const urgent = secondsLeft !== null && secondsLeft > 0 && secondsLeft <= 120;

  const handleCopyCode = async () => {
    await copyToClipboard(order.orderCode);
    setCopied(true);
    emitToast({ message: `${t('erpCopied')}: ${order.orderCode}`, tone: 'celestial', durationMs: 2200 });
    window.setTimeout(() => setCopied(false), 1800);
  };

  return (
    <section className="ww-qr ww-stack" aria-label="SEPay VietQR">
      <p className="ww-eyebrow">SEPAY / VIETQR</p>
      <h2 className="tabular-nums">{order.orderCode}</h2>
      <div className="ww-actions">
        <Button
          type="button"
          variant="secondary"
          data-copied={copied ? 'true' : undefined}
          onClick={() => {
            void handleCopyCode();
          }}
        >
          {copied ? <Check size={15} aria-hidden="true" /> : <Copy size={15} aria-hidden="true" />}
          <span>{copied ? t('erpCopied') : t('erpCopyOrderCode')}</span>
        </Button>
      </div>
      <p className="ww-price ww-price-large tabular-nums">{formatMoney(order.finalAmount, locale)}</p>
      {paid && (
        <div className="ww-paid-seal" aria-hidden="true">
          <svg width="28" height="28" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="square" strokeLinejoin="miter">
            <path d="M5 12.5L10 17.5L19 7.5" pathLength={1} />
          </svg>
        </div>
      )}
      <p role="status">{paid ? t('paymentReceived') : t(order.status)}</p>
      {order.status === 'PENDING_PAYMENT' && !expired && order.qrUrl && (
        <>
          <div data-theme="dark" className="ww-qr-frame">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img className="ww-qr-image" src={order.qrUrl} alt={`VietQR ${order.orderCode}`} width={320} height={380} referrerPolicy="no-referrer" />
            <div className="ww-qr-scan-area" aria-hidden="true">
              <span className="ww-qr-scanline" />
            </div>
          </div>
          <div className="ww-qr-progress" aria-hidden="true">
            <div className="ww-qr-progress-fill" data-urgent={urgent ? 'true' : undefined} style={{ width: `${progressPct.toFixed(1)}%` }} />
          </div>
          <p>
            {t('reservationRemaining')} <CountdownTimer until={order.expiresAt} onExpire={expire} onTick={handleTick} />
          </p>
          <p>{t('qrHint')}</p>
        </>
      )}
      {expired && !paid && (
        <p className="ww-notice ww-error" role="status">
          {t('qrExpiredHint')}
        </p>
      )}
      {error && (
        <p className="ww-error" role="alert">
          {errorText(error)}
        </p>
      )}
      <p>{t('confirmationNotice')}</p>
      {paid && !user && !order.userId && initial.guestOrderToken && order.customerEmail && !claimed && (
        <section className="ww-panel ww-stack ww-claim-box" aria-label={t('claimAccountTitle')}>
          <h3>{t('claimAccountTitle')}</h3>
          <p className="ww-muted">
            {t('claimAccountHint').replace('{pts}', String(Math.floor(order.finalAmount / 1000)))}
          </p>
          <p className="ww-muted tabular-nums">{order.customerEmail}</p>
          <form
            className="ww-stack"
            onSubmit={event => {
              event.preventDefault();
              if (!isStrongPassword(claimPassword)) {
                setClaimError(new Error(t('passwordInvalid')));
                return;
              }
              setClaimBusy(true);
              setClaimError(null);
              void ordersApi
                .claimAccount(order.orderCode, { password: claimPassword }, initial.guestOrderToken ?? undefined)
                .then(async res => {
                  setOrder(prev => ({ ...prev, userId: res.data.user.id }));
                  setClaimed(true);
                  await refreshAccount();
                  emitToast({ message: t('claimAccountDone'), tone: 'gold' });
                })
                .catch(err => setClaimError(err as Error))
                .finally(() => setClaimBusy(false));
            }}
          >
            <Input
              label={t('password')}
              name="claimPassword"
              type="password"
              autoComplete="new-password"
              value={claimPassword}
              onChange={e => setClaimPassword(e.target.value)}
              hint={t('passwordHint')}
              required
              minLength={8}
              maxLength={72}
            />
            {claimError && <p className="ww-error" role="alert">{errorText(claimError)}</p>}
            <Button type="submit" state={claimBusy ? 'loading' : 'default'}>
              {t('claimAccountSubmit')}
            </Button>
          </form>
        </section>
      )}
      {claimed && <p className="ww-notice" role="status">{t('claimAccountDone')}</p>}
      <div className="ww-actions">
        {order.shippingMethod === 'EXPRESS_HCM' && paid && config?.messengerPageUrl && (
          <a className="ww-button" href={config.messengerPageUrl} target="_blank" rel="noreferrer">
            {t('expressMessenger')}
          </a>
        )}
        {allowCancel && order.status === 'PENDING_PAYMENT' && !expired && !paid && (
          <Button
            variant="secondary"
            state={cancelling ? 'loading' : 'default'}
            disabled={cancelling}
            onClick={() => {
              setCancelling(true);
              setError(null);
              const token = order.guestOrderToken ?? initial.guestOrderToken ?? undefined;
              void ordersApi
                .cancel(order.orderCode, token ? { guestOrderToken: token } : {})
                .then(() => {
                  forgetPendingPayment(order.orderCode);
                  emitToast({ message: t('orderCancelled'), tone: 'celestial', durationMs: 2600 });
                  onCancelled?.();
                })
                .catch(cause => setError(cause as Error))
                .finally(() => setCancelling(false));
            }}
          >
            {t('cancelOrder')}
          </Button>
        )}
        <Link className="ww-text-link" href={order.userId ? `/tai-khoan/don-hang/${order.orderCode}` : '/tra-cuu-don'}>
          {t('lookup')}
        </Link>
        <Button variant="secondary" onClick={() => window.dispatchEvent(new Event('ww:open-chat'))}>
          {t('support')}
        </Button>
      </div>
    </section>
  );
}
