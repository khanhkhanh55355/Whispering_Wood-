'use client';
import { useEffect, useState } from 'react';
import { useLocale } from '@/features/account/AppProviders';
import { useAuthForm } from '@/features/account/useAuthForm';
import { ordersApi } from '@/lib/api/orders.api';
import { isTicketWindowOpen } from '@/features/support/ticketWindow';
import { useStoreConfig } from '@/features/catalog/useStoreConfig';
import type { OrderDetail } from '@/types/orders.types';
import { formatMoney } from '@/lib/format';
import { Button } from '@/components/ui/Button';
import { OrderSupportTicketModal } from '@/components/support/OrderSupportTicketModal';
import { forgetPendingPayment } from '@/features/checkout/pendingPaymentStorage';
import {
  MEMBER_ORDER_PROGRESS_STEPS,
  memberOrderStatusDetailKey,
  memberOrderStatusGroup,
  memberOrderStatusLabelKey,
} from '@/features/account/memberOrderStatus';

export function OrderView({ order, refresh }: { order: OrderDetail; refresh?: () => void }) {
  const { t, locale, errorText } = useLocale();
  const { config } = useStoreConfig();
  const [ticket, setTicket] = useState(false);
  const form = useAuthForm();
  const [now, setNow] = useState(Date.now());

  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(timer);
  }, []);

  const openWindow = isTicketWindowOpen(order, now);
  const currentGroup = memberOrderStatusGroup(order.status);
  const statusDetailKey = memberOrderStatusDetailKey(order.status);

  return (
    <section className="ww-panel ww-stack">
      <h2 className="tabular-nums">{order.orderCode}</h2>
      <div className="ww-order-status-summary">
        <p className="ww-price">
          {t(memberOrderStatusLabelKey(order.status))}
          {order.paymentStatus && ` · ${t(order.paymentStatus)}`}
        </p>
        {statusDetailKey && (
          <p className="ww-muted ww-order-status-note">
            {t('orderStatusDetailNote')}: {t(statusDetailKey)}
          </p>
        )}
      </div>
      <ol className="ww-order-progress">
        {MEMBER_ORDER_PROGRESS_STEPS.map(step => (
          <li key={step.key} aria-current={currentGroup === step.key ? 'step' : undefined}>
            {t(step.labelKey)}
          </li>
        ))}
      </ol>
      {order.items?.map(item => (
        <p key={item.id}>
          {item.quantity} × {item.productTitle} · {item.variantName} ·{' '}
          <span className="tabular-nums">{formatMoney(item.unitPrice, locale)}</span>
        </p>
      ))}
      {order.finalAmount !== undefined && (
        <dl className="ww-summary">
          <div>
            <dt>{t('subtotal')}</dt>
            <dd>{formatMoney(order.subtotal, locale)}</dd>
          </div>
          <div>
            <dt>{t('discount')}</dt>
            <dd>−{formatMoney(order.discountAmount, locale)}</dd>
          </div>
          <div>
            <dt>{t('pointsUsed')}</dt>
            <dd>{order.pointsUsed}</dd>
          </div>
          <div>
            <dt>{t('total')}</dt>
            <dd>{formatMoney(order.finalAmount, locale)}</dd>
          </div>
        </dl>
      )}
      <p>
        {order.expectedEtaText}
        {order.etaDelayReason && ` · ${order.etaDelayReason}`}
      </p>
      {order.trackingUrl && (
        <a className="ww-text-link" href={order.trackingUrl} target="_blank" rel="noreferrer">
          SPX · {order.trackingCode} ↗
        </a>
      )}
      {order.street && <p>{[order.street, order.ward, order.district, order.province].join(', ')}</p>}
      <div className="ww-actions">
        {order.status === 'PENDING_PAYMENT' && (
          <Button
            variant="secondary"
            state={form.busy ? 'loading' : 'default'}
            onClick={() => {
              void form.run(async () => {
                await ordersApi.cancel(order.orderCode, order.guestOrderToken ? { guestOrderToken: order.guestOrderToken } : {});
                forgetPendingPayment(order.orderCode);
                refresh?.();
              });
            }}
          >
            {t('cancelOrder')}
          </Button>
        )}
        <Button variant="secondary" disabled={!openWindow} onClick={() => setTicket(true)}>
          {t('ticketTitle')}
        </Button>
        {!openWindow && (
          <>
            {config?.messengerPageUrl && (
              <a className="ww-button" href={config.messengerPageUrl} target="_blank" rel="noreferrer">
                {t('messenger')}
              </a>
            )}
            <Button variant="secondary" onClick={() => window.dispatchEvent(new Event('ww:open-chat'))}>
              {t('support')}
            </Button>
          </>
        )}
      </div>
      {!openWindow && <p>{t('ticketExpired')}</p>}
      {form.error && (
        <p role="alert" className="ww-error">
          {errorText(form.error)}
        </p>
      )}
      <OrderSupportTicketModal order={order} open={ticket} onClose={() => setTicket(false)} messengerUrl={config?.messengerPageUrl} />
    </section>
  );
}
