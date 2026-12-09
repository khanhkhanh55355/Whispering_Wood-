'use client';
import { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import type { OrderDetail } from '@/types/orders.types';
import { ordersApi } from '@/lib/api/orders.api';
import { AppError } from '@/lib/api/client';
import { useLocale } from '@/features/account/AppProviders';
import { useStoreConfig } from '@/features/catalog/useStoreConfig';
import { formatMoney } from '@/lib/format';
import { CountdownTimer } from './CountdownTimer';
import { Button } from '@/components/ui/Button';
export function SepayQrPanel({ initial }: { initial: OrderDetail }) {
  const [order, setOrder] = useState(initial); const [expired, setExpired] = useState(false); const [error, setError] = useState<Error | null>(null); const { t, locale, errorText } = useLocale(); const { config } = useStoreConfig();
  const expire = useCallback(() => setExpired(true), []);
  useEffect(() => {
    let active = true; let timer: ReturnType<typeof setTimeout>;
    async function poll() {
      let delay = 4000;
      try {
        if (!document.hidden) { const next = (await ordersApi.detail(initial.orderCode, initial.guestOrderToken ?? undefined)).data; if (!active) return; setOrder(next); setError(null); if (next.status !== 'PENDING_PAYMENT') return; }
      } catch (cause) { if (!active) return; setError(cause as Error); if (cause instanceof AppError) { if (cause.status === 401 || cause.status === 404) return; delay = Math.max(4000, (cause.retryAfter ?? 4) * 1000); } }
      if (active) timer = setTimeout(poll, delay);
    }
    if (order.status === 'PENDING_PAYMENT') void poll();
    return () => { active = false; clearTimeout(timer); };
    // The initial order identity owns this polling session. Cleanup also cancels late results.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [initial.orderCode, initial.guestOrderToken]);
  const paid = order.paymentStatus === 'PAID' || !!order.paidAt;
  return <section className="ww-qr ww-stack" aria-label="SEPay VietQR"><p className="ww-eyebrow">SEPAY / VIETQR</p><h2 className="tabular-nums">{order.orderCode}</h2><p className="ww-price ww-price-large tabular-nums">{formatMoney(order.finalAmount, locale)}</p><p role="status">{paid ? t('paymentReceived') : t(order.status)}</p>{order.status === 'PENDING_PAYMENT' && !expired && order.qrUrl && <>
    {/* eslint-disable-next-line @next/next/no-img-element */}
    <img className="ww-qr-image" src={order.qrUrl} alt={`VietQR ${order.orderCode}`} width={320} height={380} referrerPolicy="no-referrer" /><p>{t('reservationRemaining')} <CountdownTimer until={order.expiresAt} onExpire={expire} /></p><p>{t('qrHint')}</p></>}{expired && !paid && <p className="ww-notice ww-error" role="status">{t('qrExpiredHint')}</p>}{error && <p className="ww-error" role="alert">{errorText(error)}</p>}<p>{t('confirmationNotice')}</p><div className="ww-actions">{order.shippingMethod === 'EXPRESS_HCM' && paid && config?.messengerPageUrl && <a className="ww-button" href={config.messengerPageUrl} target="_blank" rel="noreferrer">{t('expressMessenger')}</a>}<Link className="ww-text-link" href={order.userId ? `/tai-khoan/don-hang/${order.orderCode}` : '/tra-cuu-don'}>{t('lookup')}</Link><Button variant="secondary" onClick={() => window.dispatchEvent(new Event('ww:open-chat'))}>{t('support')}</Button></div></section>;
}
