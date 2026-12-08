'use client';
import { useState } from 'react';
import type { OrderDetail } from '@/types/orders.types';
import { ordersApi } from '@/lib/api/orders.api';
import { useLocale } from '@/features/account/AppProviders';
import { useStoreConfig } from '@/features/catalog/useStoreConfig';
import { useAuthForm } from '@/features/account/useAuthForm';
import { Input } from '@/components/ui/Input';
import { Button } from '@/components/ui/Button';
import { OrderSupportTicketModal } from '@/components/support/OrderSupportTicketModal';
export function GuestOrderSupport() {
  const { t } = useLocale(); const { config } = useStoreConfig(); const form = useAuthForm(); const [order, setOrder] = useState<OrderDetail | null>(null); const [open, setOpen] = useState(false);
  return <main className="ww-auth"><div><h1>{t('lookup')}</h1><p className="ww-muted">{t('guestContact')}</p></div><section className="ww-auth-panel ww-stack"><form className="ww-stack" onSubmit={event => { event.preventDefault(); const data = new FormData(event.currentTarget); void form.run(async () => { const result = await ordersApi.lookup({ orderCode: String(data.get('orderCode')).trim(), contact: String(data.get('contact')).trim() }); setOrder(result.data); }); }}><Input label={t('orderCode')} name="orderCode" required maxLength={255} /><Input label={t('guestContact')} name="contact" required maxLength={255} /><Button type="submit" state={form.busy ? 'loading' : 'default'}>{t('lookup')}</Button></form>{form.error && <p role="alert" className="ww-error">{form.error.message}</p>}{order && <><p className="font-mono-meta">{order.orderCode}</p><Button onClick={() => setOpen(true)}>{t('ticketTitle')}</Button><OrderSupportTicketModal key={order.orderCode} open={open} onClose={() => setOpen(false)} order={order} messengerUrl={config?.messengerPageUrl} /></>}</section></main>;
}
