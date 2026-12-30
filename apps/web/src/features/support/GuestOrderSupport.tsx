'use client';
import { useState } from 'react';
import type { OrderDetail } from '@/types/orders.types';
import { ordersApi } from '@/lib/api/orders.api';
import { useLocale } from '@/features/account/AppProviders';
import { useAuthForm } from '@/features/account/useAuthForm';
import { Input } from '@/components/ui/Input';
import { Button } from '@/components/ui/Button';
import { OrderView } from '@/components/store/OrderView';
import { SepayQrPanel } from '@/components/store/SepayQrPanel';
import { isPendingOrderActive, rememberPendingPayment } from '@/features/checkout/pendingPaymentStorage';
import { failValidation, isValidEmail, isValidPhone, requireTrimmed } from '@/lib/validation';
export function GuestOrderSupport() {
  const { t, errorText } = useLocale(); const form = useAuthForm(); const [order, setOrder] = useState<OrderDetail | null>(null);
  return <main className="ww-store-page ww-stack"><div className="ww-section-head"><div><h1>{t('lookupTitle')}</h1></div></div><section className="ww-panel ww-stack"><form className="ww-form-grid" onSubmit={event => { event.preventDefault(); setOrder(null); const data = new FormData(event.currentTarget); void form.run(async () => { const orderCode = requireTrimmed(data.get('orderCode'), 'Vui lòng nhập mã đơn hàng.', 255); const contact = requireTrimmed(data.get('contact'), 'Vui lòng nhập số điện thoại hoặc email đặt hàng.', 255); if (!isValidPhone(contact) && !isValidEmail(contact)) failValidation('Vui lòng nhập đúng số điện thoại VN (10 số) hoặc email.'); const result = await ordersApi.lookup({ orderCode, contact }); setOrder(result.data); if (result.data.guestOrderToken && isPendingOrderActive(result.data)) { rememberPendingPayment({ code: result.data.orderCode, token: result.data.guestOrderToken }); } }); }}><Input label={t('orderCode')} name="orderCode" placeholder="WW26120801" required maxLength={255} /><Input label={t('guestContact')} name="contact" placeholder="0909123456 / email@domain.com" required maxLength={255} /><Button type="submit" className="ww-lookup-submit" state={form.busy ? 'loading' : 'default'}>{t('lookup')}</Button></form>{form.error && <p role="alert" className="ww-error">{errorText(form.error)}</p>}</section>{order && <OrderView key={order.orderCode} order={order} refresh={() => { void form.run(async () => { setOrder((await ordersApi.detail(order.orderCode, order.guestOrderToken ?? undefined)).data); }); }} />}{order?.status === 'PENDING_PAYMENT' && <SepayQrPanel initial={order} />}</main>;
}
