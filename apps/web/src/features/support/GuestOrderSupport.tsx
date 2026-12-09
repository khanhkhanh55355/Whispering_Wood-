'use client';
import { useState } from 'react';
import type { OrderDetail } from '@/types/orders.types';
import { ordersApi } from '@/lib/api/orders.api';
import { useLocale } from '@/features/account/AppProviders';
import { useAuthForm } from '@/features/account/useAuthForm';
import { Input } from '@/components/ui/Input';
import { Button } from '@/components/ui/Button';
import { OrderView } from '@/features/account/AccountPages';
import { SepayQrPanel } from '@/components/store/SepayQrPanel';
export function GuestOrderSupport() {
  const { t, errorText } = useLocale(); const form = useAuthForm(); const [order, setOrder] = useState<OrderDetail | null>(null);
  return <main className="ww-store-page ww-stack"><div className="ww-section-head"><div><p className="ww-eyebrow">{t('lookupEyebrow')}</p><h1>{t('lookup')}</h1><p className="ww-muted">{t('guestContact')}</p></div></div><section className="ww-panel ww-stack"><form className="ww-form-grid" onSubmit={event => { event.preventDefault(); setOrder(null); const data = new FormData(event.currentTarget); void form.run(async () => { const result = await ordersApi.lookup({ orderCode: String(data.get('orderCode')).trim(), contact: String(data.get('contact')).trim() }); setOrder(result.data); }); }}><Input label={t('orderCode')} name="orderCode" required maxLength={255} /><Input label={t('guestContact')} name="contact" required maxLength={255} /><Button type="submit" state={form.busy ? 'loading' : 'default'}>{t('lookup')}</Button></form>{form.error && <p role="alert" className="ww-error">{errorText(form.error)}</p>}</section>{order && <OrderView key={order.orderCode} order={order} refresh={() => { void form.run(async () => { setOrder((await ordersApi.detail(order.orderCode, order.guestOrderToken ?? undefined)).data); }); }} />}{order?.status === 'PENDING_PAYMENT' && <SepayQrPanel initial={order} />}</main>;
}
