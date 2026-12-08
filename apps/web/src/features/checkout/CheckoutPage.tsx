'use client';
import { useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { useAccount, useLocale } from '@/features/account/AppProviders';
import { useAuthForm } from '@/features/account/useAuthForm';
import { useCart } from '@/features/cart/useCart';
import { useResource } from '@/features/catalog/useResource';
import { authApi } from '@/lib/api/auth.api';
import { ordersApi } from '@/lib/api/orders.api';
import { AppError } from '@/lib/api/client';
import type { BasketRequest, CheckoutRequest, OrderDetail, ShippingMethod } from '@/types/orders.types';
import { CartSummary, ShippingNotices } from '@/components/store/CartSummary';
import { SepayQrPanel } from '@/components/store/SepayQrPanel';
import { StoreStates } from '@/components/store/StoreStates';
import { Button } from '@/components/ui/Button';
import { Input } from '@/components/ui/Input';
export function CheckoutPage() {
  const { user, loading: authLoading } = useAccount(); const { t, locale } = useLocale(); const cart = useCart(); const form = useAuthForm(); const [order, setOrder] = useState<OrderDetail | null>(null); const submitted = useRef(false);
  const [shippingMethod, setShipping] = useState<ShippingMethod>('SPX_STANDARD'); const [benefits, setBenefits] = useState({ voucherCode: '', redeemPoints: 0 }); const [addressId, setAddress] = useState(''); const [saveAddress, setSaveAddress] = useState(false);
  const [resumeDone, setResumeDone] = useState(false); const [uncertain, setUncertain] = useState(false);
  const member = user?.role === 'MEMBER';
  const addresses = useResource(() => authApi.addresses().then(r => r.data), `checkout-addresses:${user?.id}`, member);
  const basket: BasketRequest = { items: cart.items, locale, shippingMethod, ...benefits, voucherCode: benefits.voucherCode || undefined };
  const quote = useResource(() => ordersApi.preview(basket).then(r => r.data), `checkout:${JSON.stringify(basket)}:${user?.id}`, resumeDone && cart.ready && cart.items.length > 0 && !order);
  useEffect(() => {
    if (authLoading) return;
    let active = true;
    async function restore() {
      try {
        const saved = JSON.parse(sessionStorage.getItem('ww-payment') ?? 'null') as { code: string; token?: string; owner?: string } | null;
        if (saved && saved.owner === user?.id) { const result = await ordersApi.detail(saved.code, saved.token); if (active) setOrder(result.data); }
      } catch { /* A stale payment can always be retrieved through authenticated order lookup. */ }
      finally { if (active) setResumeDone(true); }
    }
    void restore(); return () => { active = false; };
  }, [authLoading, user?.id]);
  if (order) return <main className="ww-store-page ww-stack"><h1>{t('checkout')}</h1><SepayQrPanel key={order.orderCode} initial={order} /><Button variant="secondary" onClick={() => { sessionStorage.removeItem('ww-payment'); setOrder(null); submitted.current = false; }}>{t('continueShopping')}</Button></main>;
  return <main className="ww-store-page ww-stack"><p className="ww-eyebrow">05 / SECURE CHECKOUT</p><h1>{t('checkout')}</h1>{member && cart.guestCount > 0 && <Link className="ww-text-link" href="/gio-hang">{t('importGuest')} ({cart.guestCount})</Link>}{uncertain && <div className="ww-notice"><p>{t('orderUncertain')}</p><Link className="ww-text-link" href="/tra-cuu-don">{t('lookup')}</Link></div>}<StoreStates loading={!resumeDone || (!cart.ready && !cart.error)} error={cart.error} retry={cart.refresh} empty={cart.ready && !cart.items.length} />{cart.ready && !cart.items.length && <Link className="ww-text-link" href="/san-pham">{t('continueShopping')}</Link>}{quote.data && <ShippingNotices quote={quote.data} shippingMethod={shippingMethod} />}<StoreStates {...quote} />{cart.items.length > 0 && <div className="ww-checkout-layout"><div className="ww-stack"><section className="ww-panel ww-stack"><h2>{t('benefits')}</h2><p className="ww-muted">{t('benefitsHint')}</p><form className="ww-form-grid" onSubmit={event => { event.preventDefault(); const data = new FormData(event.currentTarget); setBenefits({ voucherCode: String(data.get('voucherCode')).trim(), redeemPoints: Number(data.get('redeemPoints') ?? 0) }); }}><Input label={t('voucher')} name="voucherCode" maxLength={255} /><Input label={t('redeemPoints')} name="redeemPoints" type="number" min={0} max={2147483647} step={1} disabled={!member} defaultValue={0} hint={member ? `${t('balance')}: ${user.availablePoints}` : t('loginForPoints')} /><Button type="submit" variant="secondary" disabled={form.busy}>{t('apply')}</Button></form></section>
    <form className="ww-panel ww-stack" onSubmit={event => {
      event.preventDefault(); if (submitted.current || !quote.data || quote.loading || cart.busy) return;
      const data = new FormData(event.currentTarget);
      void form.run(async () => {
        submitted.current = true;
        const body: CheckoutRequest = { ...basket, acceptedPolicy: true, ...(addressId ? { addressId } : Object.fromEntries(['customerName', 'customerPhone', 'province', 'district', 'ward', 'street'].map(key => [key, String(data.get(key)).trim()]))), ...(data.get('customerEmail') ? { customerEmail: String(data.get('customerEmail')).trim() } : {}), ...(data.get('customerNote') ? { customerNote: String(data.get('customerNote')).trim() } : {}), ...(data.get('extraContact') ? { extraContact: String(data.get('extraContact')).trim() } : {}), ...(member && !addressId && saveAddress ? { saveAddress: true, ...(data.get('replaceAddressId') ? { replaceAddressId: String(data.get('replaceAddressId')) } : {}) } : {}) };
        try {
          const created = (await ordersApi.create(body)).data;
          setOrder(created);
          try { sessionStorage.setItem('ww-payment', JSON.stringify({ code: created.orderCode, token: created.guestOrderToken ?? undefined, owner: user?.id })); } catch { /* Storage can be disabled; keep the successful order on screen. */ }
          // Never retry order creation after a successful response, even when clearing the cart fails.
          try { await cart.clear(); } catch { /* The payment remains available above. */ }
        } catch (error) { if (error instanceof AppError && (error.code === 'NETWORK_ERROR' || error.status >= 500)) setUncertain(true); else submitted.current = false; throw error; }
      });
    }}><h2>{t('deliveryDetails')}</h2>{member && <><StoreStates {...addresses} /><label className="ww-field">{t('savedAddress')}<select className="ww-input" value={addressId} onChange={e => setAddress(e.target.value)}><option value="">{t('newAddress')}</option>{addresses.data?.map(a => <option value={a.id} key={a.id}>{a.fullName} · {a.street}, {a.province}</option>)}</select></label></>}{!addressId && <div className="ww-form-grid"><Input label={t('fullName')} name="customerName" autoComplete="name" defaultValue={user?.fullName} required maxLength={255} /><Input label={t('phoneRequired')} name="customerPhone" type="tel" autoComplete="tel" defaultValue={user?.phone ?? ''} required pattern="0[35789][0-9]{8}" />{(['province', 'district', 'ward', 'street'] as const).map(key => <Input key={key} label={t(key)} name={key} required maxLength={255} autoComplete={key === 'street' ? 'street-address' : 'off'} />)}</div>}<Input label={t('email')} name="customerEmail" type="email" autoComplete="email" defaultValue={user?.email} maxLength={254} /><Input label={t('extraContact')} name="extraContact" maxLength={255} /><label className="ww-field">{t('note')}<textarea className="ww-input" name="customerNote" maxLength={2000} rows={3} /></label><label className="ww-field">{t('shippingMethod')}<select className="ww-input" value={shippingMethod} onChange={event => setShipping(event.target.value as ShippingMethod)}><option value="SPX_STANDARD">{t('SPX_STANDARD')}</option><option value="EXPRESS_HCM">{t('EXPRESS_HCM')}</option></select></label><p className="ww-muted">{t('expressHint')}</p>{member && !addressId && <><label className="ww-check"><input type="checkbox" checked={saveAddress} onChange={event => setSaveAddress(event.target.checked)} />{t('saveAddress')}</label>{saveAddress && (addresses.data?.length ?? 0) >= 3 && <label className="ww-field">{t('replaceAddress')}<select className="ww-input" name="replaceAddressId" required><option value="">{t('chooseAddress')}</option>{addresses.data?.map(a => <option key={a.id} value={a.id}>{a.street}, {a.province}</option>)}</select></label>}</>}<label className="ww-check"><input name="acceptedPolicy" type="checkbox" required />{t('acceptPolicy')}</label><div className="ww-actions"><Link className="ww-text-link" href="/chinh-sach/purchase-policy">{t('purchasePolicy')}</Link><Link className="ww-text-link" href="/chinh-sach/return-policy">{t('returnPolicy')}</Link></div>{form.error && <div className="ww-error" role="alert"><p>{form.error.message}</p>{form.error.details?.map((error, i) => <p key={i}>{error.field}: {error.issue}</p>)}</div>}<Button type="submit" state={form.busy ? 'loading' : 'default'} disabled={uncertain || !quote.data || quote.loading || cart.busy || (member && addresses.loading)}>{t('createOrder')}</Button></form></div>{quote.data && <CartSummary quote={quote.data} />}</div>}</main>;
}
