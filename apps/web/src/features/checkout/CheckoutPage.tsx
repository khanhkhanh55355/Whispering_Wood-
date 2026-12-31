'use client';
import { useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { useAccount, useLocale } from '@/features/account/AppProviders';
import { useAuthForm } from '@/features/account/useAuthForm';
import { useCart } from '@/features/cart/useCart';
import { useResource } from '@/features/catalog/useResource';
import { authApi } from '@/lib/api/auth.api';
import { ordersApi } from '@/lib/api/orders.api';
import { AppError } from '@/lib/api/client';
import type { BasketRequest, CheckoutRequest, OrderDetail, PendingOrder, ShippingMethod } from '@/types/orders.types';
import { CartSummary, ShippingNotices } from '@/components/store/CartSummary';
import { SepayQrPanel } from '@/components/store/SepayQrPanel';
import { StoreStates } from '@/components/store/StoreStates';
import { Button } from '@/components/ui/Button';
import { Input } from '@/components/ui/Input';
import { BoneSkeleton } from '@/components/ui/BoneSkeleton';
import { CartSummaryFixture } from '@/components/ui/SkeletonFixtures';
import { PHONE_PATTERN, VOUCHER_CODE_PATTERN, failValidation, isHcmProvince, isValidEmail, isValidPhone, isValidVoucherCode, optionalTrimmed, requireTrimmed } from '@/lib/validation';
import { formatMoney } from '@/lib/format';
import {
  PendingOrderModal,
  clearActivePayment,
  consumeResumePayment,
  findPendingPayment,
  forgetPendingPayment,
  isPendingOrderActive,
  readPayment,
  readPendingPayments,
  rememberPendingPayment,
} from './PendingOrders';
import { shouldAutoRestoreActivePayment } from './pendingPaymentStorage';
export function CheckoutPage() {
  const { user, loading: authLoading } = useAccount(); const { t, locale, errorText } = useLocale(); const router = useRouter(); const searchParams = useSearchParams(); const cart = useCart(); const form = useAuthForm(); const benefitForm = useAuthForm(); const [order, setOrder] = useState<OrderDetail | null>(null); const submitted = useRef(false); const checkoutAttempt = useRef<{ body: string; key: string } | null>(null);
  const [shippingMethod, setShipping] = useState<ShippingMethod>('SPX_STANDARD'); const [benefits, setBenefits] = useState({ voucherCode: '', redeemPoints: 0 }); const [addressId, setAddress] = useState(''); const [saveAddress, setSaveAddress] = useState(false); const [acceptedPolicy, setAcceptedPolicy] = useState(false);
  const [pendingOrders, setPendingOrders] = useState<PendingOrder[] | null>(null);
  const [resumeDone, setResumeDone] = useState(false); const [uncertain, setUncertain] = useState(false);
  const member = user?.role === 'MEMBER';
  const urlResume = searchParams.get('resume');
  const cartItemsCountRef = useRef(cart.items.length);
  cartItemsCountRef.current = cart.items.length;
  const addresses = useResource(() => authApi.addresses().then(r => r.data), `checkout-addresses:${user?.id}`, member);
  const basket: BasketRequest = { items: cart.items, locale, shippingMethod, ...benefits, voucherCode: benefits.voucherCode || undefined };
  const quote = useResource(() => ordersApi.preview(basket).then(r => r.data), `checkout:${JSON.stringify(basket)}:${user?.id}`, resumeDone && cart.ready && cart.items.length > 0 && !order, { keepPreviousData: true });
  useEffect(() => {
    window.dispatchEvent(new CustomEvent('ww:active-qr-order', { detail: order?.orderCode ?? null }));
    return () => {
      window.dispatchEvent(new CustomEvent('ww:active-qr-order', { detail: null }));
    };
  }, [order?.orderCode]);
  useEffect(() => {
    const onResume = (event: Event) => {
      const detail = (event as CustomEvent<OrderDetail>).detail;
      if (!detail) return;
      consumeResumePayment(user?.id);
      setOrder(detail);
      setPendingOrders(null);
      setResumeDone(true);
    };
    window.addEventListener('ww:resume-payment', onResume);
    return () => window.removeEventListener('ww:resume-payment', onResume);
  }, [user?.id]);
  useEffect(() => {
    if (authLoading || (!cart.ready && !cart.error)) return;
    let active = true;
    async function restore() {
      try {
        const intent = consumeResumePayment(user?.id);
        const explicitCode = urlResume || intent?.code || null;
        const saved = readPayment(user?.id);
        const mode = shouldAutoRestoreActivePayment({
          explicitResumeCode: explicitCode,
          cartItemCount: cartItemsCountRef.current,
          hasActivePayment: Boolean(saved),
        });
        if (mode === 'explicit' && explicitCode) {
          const token = intent?.token ?? findPendingPayment(explicitCode, user?.id)?.token;
          const result = await ordersApi.detail(explicitCode, token);
          if (active) setOrder(result.data);
          if (!isPendingOrderActive(result.data)) forgetPendingPayment(explicitCode);
        } else if (mode === 'active' && saved) {
          const result = await ordersApi.detail(saved.code, saved.token);
          if (isPendingOrderActive(result.data)) {
            if (active) setOrder(result.data);
          } else {
            forgetPendingPayment(saved.code);
          }
        }
      } catch { /* A stale payment can always be retrieved through authenticated order lookup. */ }
      finally { if (active) setResumeDone(true); }
    }
    void restore(); return () => { active = false; };
  }, [authLoading, cart.ready, cart.error, user?.id, urlResume]);
  if (order) {
    const hasCartItems = cart.items.length > 0;
    const leaveQr = () => {
      clearActivePayment();
      setOrder(null);
      submitted.current = false;
      checkoutAttempt.current = null;
      if (!hasCartItems) router.push('/san-pham');
    };
    return (
      <main className="ww-store-page ww-stack">
        <h1>{t('checkout')}</h1>
        <SepayQrPanel
          key={order.orderCode}
          initial={order}
          allowCancel
          onCancelled={() => {
            setOrder(null);
            submitted.current = false;
            checkoutAttempt.current = null;
            quote.retry();
          }}
        />
        <div className="ww-actions ww-qr-footer-actions">
          <Button variant="secondary" onClick={leaveQr}>
            {hasCartItems ? t('backToCheckout') : t('continueShopping')}
          </Button>
        </div>
      </main>
    );
  }
  return <main className="ww-store-page ww-stack"><PendingOrderModal orders={pendingOrders} close={() => setPendingOrders(null)} resumed={value => { consumeResumePayment(user?.id); setOrder(value); setPendingOrders(null); }} cancelled={() => { setPendingOrders(null); checkoutAttempt.current = null; submitted.current = false; quote.retry(); }} /><header className="ww-section-head"><div><p className="ww-eyebrow">{t('checkoutEyebrow')}</p><h1>{t('checkout')}</h1></div></header><div className="ww-checkout-stage ww-stack" data-state={(!resumeDone || !cart.ready || cart.items.length > 0) ? 'active' : 'empty'}>{member && cart.guestCount > 0 && <Link className="ww-text-link" href="/gio-hang">{t('importGuest')} ({cart.guestCount})</Link>}{uncertain && <div className="ww-notice"><p>{t('orderUncertain')}</p><Link className="ww-text-link" href="/tra-cuu-don">{t('lookup')}</Link></div>}<StoreStates loading={!resumeDone || (!cart.ready && !cart.error)} error={cart.error} retry={cart.refresh} empty={resumeDone && cart.ready && !cart.items.length} emptyMessage="cartEmpty" />{resumeDone && cart.ready && !cart.items.length && <Link className="ww-text-link" href="/san-pham">{t('continueShopping')}</Link>}{resumeDone && cart.ready && cart.items.length > 0 && <div className="ww-checkout-notices">{quote.data && <ShippingNotices quote={quote.data} shippingMethod={shippingMethod} />}</div>}{quote.data?.hasOrderItem && !member && <p className="ww-notice">{t('guestBody')} <Link className="ww-text-link" href="/dang-nhap?next=/thanh-toan">{t('login')}</Link></p>}<StoreStates error={quote.error} retry={quote.retry} />{((resumeDone && cart.ready && cart.items.length > 0) || (typeof window !== 'undefined' && (window as { __BONEYARD_BUILD?: boolean }).__BONEYARD_BUILD)) && <div className="ww-checkout-layout"><div className="ww-stack"><section className="ww-panel ww-stack"><h2>{t('benefits')}</h2><details className="ww-inline-disclosure"><summary>{t('details')}</summary><p className="ww-muted">{t('benefitsHint')}</p></details><form className="ww-form-grid" onSubmit={event => { event.preventDefault(); const data = new FormData(event.currentTarget); const rawVoucher = String(data.get('voucherCode') ?? '').trim(); if (rawVoucher && !isValidVoucherCode(rawVoucher)) { void benefitForm.run(async () => failValidation('Mã giảm giá chỉ gồm chữ, số, dấu gạch ngang hoặc gạch dưới (tối đa 64 ký tự).')); return; } const rawPoints = Number(data.get('redeemPoints') ?? 0); const maxPoints = member ? user.availablePoints : 0; if (!Number.isInteger(rawPoints) || rawPoints < 0 || rawPoints > maxPoints) { void benefitForm.run(async () => failValidation(`Số điểm sử dụng phải là số nguyên từ 0 đến ${maxPoints}.`)); return; } void benefitForm.run(async () => { const prevActive = Boolean(benefits.voucherCode || benefits.redeemPoints > 0); const next = { voucherCode: rawVoucher, redeemPoints: rawPoints }; const preview = (await ordersApi.preview({ ...basket, ...next, voucherCode: rawVoucher || undefined })).data; setBenefits(next); const amountText = formatMoney(preview.discountAmount, locale); if (rawVoucher && preview.voucherId) { benefitForm.setSuccess((preview.pointsUsed > 0 ? t('voucherAndPointsAppliedShort') : t('voucherAppliedShort')).replace('{code}', rawVoucher.toUpperCase()).replace('{amount}', amountText)); } else if (rawVoucher && preview.discountAmount > 0) { benefitForm.setSuccess(t('betterOfferAppliedShort').replace('{amount}', amountText)); } else if (!rawVoucher && preview.pointsUsed > 0) { benefitForm.setSuccess(t('pointsAppliedShort').replace('{points}', String(preview.pointsUsed)).replace('{amount}', amountText)); } else if (!rawVoucher && rawPoints === 0 && prevActive) { benefitForm.setSuccess(t('benefitsRemovedShort')); } }); }}><Input label={t('voucher')} name="voucherCode" maxLength={64} pattern={VOUCHER_CODE_PATTERN} /><Input label={t('redeemPoints')} name="redeemPoints" type="number" min={0} max={member ? user.availablePoints : 0} step={1} disabled={!member} defaultValue={0} hint={member ? `${t('balance')}: ${user.availablePoints}` : t('loginForPoints')} /><Button type="submit" variant="secondary" disabled={benefitForm.busy || !quote.data || quote.loading}>{t('apply')}</Button></form>{benefitForm.error && <p role="alert" className="ww-error">{errorText(benefitForm.error)}</p>}{benefitForm.success && <p role="status" className="ww-success">{benefitForm.success}</p>}</section>
    <form className="ww-panel ww-stack" onSubmit={event => {
      event.preventDefault(); if (!acceptedPolicy || submitted.current || !quote.data || quote.loading || quote.fetching || cart.busy || benefitForm.busy || (quote.data.hasOrderItem && !member)) return;
      const data = new FormData(event.currentTarget);
      void form.run(async () => {
        const selectedAddress = addressId ? addresses.data?.find(a => a.id === addressId) : undefined;
        const shippingFields = addressId
          ? { addressId }
          : {
              customerName: requireTrimmed(data.get('customerName'), 'Vui lòng nhập họ và tên người nhận.', 255),
              customerPhone: requireTrimmed(data.get('customerPhone'), 'Vui lòng nhập số điện thoại nhận hàng.', 10),
              province: requireTrimmed(data.get('province'), 'Vui lòng nhập tỉnh/thành phố.', 255),
              district: requireTrimmed(data.get('district'), 'Vui lòng nhập quận/huyện.', 255),
              ward: requireTrimmed(data.get('ward'), 'Vui lòng nhập phường/xã.', 255),
              street: requireTrimmed(data.get('street'), 'Vui lòng nhập số nhà, tên đường.', 255),
            };
        if (!addressId && !isValidPhone(shippingFields.customerPhone!)) failValidation('Số điện thoại VN phải gồm 10 số (03/05/07/08/09).');
        const effectiveProvince = selectedAddress?.province ?? shippingFields.province ?? '';
        if (shippingMethod === 'EXPRESS_HCM' && !isHcmProvince(effectiveProvince)) {
          throw new AppError('EXPRESS_HCM_OUT_OF_AREA', 'Giao hỏa tốc chỉ áp dụng tại TP. Hồ Chí Minh.');
        }
        const customerEmail = optionalTrimmed(data.get('customerEmail'))?.toLowerCase() ?? null;
        if (!member && !customerEmail) failValidation('Khách mua nhanh cần nhập email để nhận xác nhận đơn hàng.');
        if (customerEmail && !isValidEmail(customerEmail)) failValidation('Email không đúng định dạng.');
        const customerNote = optionalTrimmed(data.get('customerNote'));
        const extraContact = optionalTrimmed(data.get('extraContact'));
        submitted.current = true;
        const body: CheckoutRequest = { ...basket, acceptedPolicy: true, ...shippingFields, ...(customerEmail ? { customerEmail } : {}), ...(customerNote ? { customerNote } : {}), ...(extraContact ? { extraContact } : {}), ...(member && !addressId && saveAddress ? { saveAddress: true, ...(data.get('replaceAddressId') ? { replaceAddressId: String(data.get('replaceAddressId')) } : {}) } : {}) };
        try {
          const serialized = JSON.stringify(body);
          if (checkoutAttempt.current?.body !== serialized) checkoutAttempt.current = { body: serialized, key: crypto.randomUUID() };
          const guestToken = readPayment(user?.id)?.token ?? readPendingPayments(user?.id)[0]?.token;
          const created = (await ordersApi.create(body, { key: checkoutAttempt.current.key, guest: !member, guestOrderToken: guestToken })).data;
          setOrder(created);
          rememberPendingPayment({ code: created.orderCode, token: created.guestOrderToken ?? undefined, owner: user?.id }, { setActive: true });
          // Never retry order creation after a successful response, even when clearing the cart fails.
          try { await cart.clear(); } catch { /* The payment remains available above. */ }
        } catch (error) { if (error instanceof AppError && error.code === 'PENDING_ORDER_LIMIT') setPendingOrders(error.pendingOrders ?? []); if (error instanceof AppError && (error.code === 'NETWORK_ERROR' || error.status >= 500)) setUncertain(true); else submitted.current = false; throw error; }
      });
    }}><h2>{t('deliveryDetails')}</h2>{member && <><StoreStates loading={addresses.loading} error={addresses.error} retry={addresses.retry} /><label className="ww-field">{t('savedAddress')}<select className="ww-input" value={addressId} onChange={e => setAddress(e.target.value)}><option value="">{t('newAddress')}</option>{addresses.data?.map(a => <option value={a.id} key={a.id}>{a.fullName} · {a.street}, {a.province}</option>)}</select></label></>}{!addressId && <div className="ww-form-grid"><Input label={t('fullName')} name="customerName" autoComplete="name" defaultValue={user?.fullName} required maxLength={255} /><Input label={t('phoneRequired')} name="customerPhone" type="tel" autoComplete="tel" defaultValue={user?.phone ?? ''} required pattern={PHONE_PATTERN} maxLength={10} />{(['province', 'district', 'ward', 'street'] as const).map(key => <Input key={key} label={t(key)} name={key} required maxLength={255} autoComplete={key === 'street' ? 'street-address' : 'off'} />)}</div>}<Input label={t('email')} name="customerEmail" type="email" autoComplete="email" defaultValue={user?.email} required={!member} maxLength={254} /><Input label={t('extraContact')} name="extraContact" maxLength={255} /><label className="ww-field">{t('note')}<textarea className="ww-input" name="customerNote" maxLength={2000} rows={3} /></label><label className="ww-field">{t('shippingMethod')}<select className="ww-input" value={shippingMethod} onChange={event => setShipping(event.target.value as ShippingMethod)}><option value="SPX_STANDARD">{t('SPX_STANDARD')}</option><option value="EXPRESS_HCM">{t('EXPRESS_HCM')}</option></select></label><p className="ww-muted">{t('expressHint')}</p>{member && !addressId && <><label className="ww-check"><input type="checkbox" checked={saveAddress} onChange={event => setSaveAddress(event.target.checked)} />{t('saveAddress')}</label>{saveAddress && (addresses.data?.length ?? 0) >= 3 && <label className="ww-field">{t('replaceAddress')}<select className="ww-input" name="replaceAddressId" required><option value="">{t('chooseAddress')}</option>{addresses.data?.map(a => <option key={a.id} value={a.id}>{a.street}, {a.province}</option>)}</select></label>}</>}<label className="ww-check"><input name="acceptedPolicy" type="checkbox" required checked={acceptedPolicy} onChange={event => setAcceptedPolicy(event.target.checked)} />{t('acceptPolicy')}</label><div className="ww-actions"><Link className="ww-text-link" href="/chinh-sach/terms-of-use" target="_blank" rel="noopener noreferrer">{t('footerTermsOfUsePolicy')}</Link><Link className="ww-text-link" href="/chinh-sach/purchase-policy" target="_blank" rel="noopener noreferrer">{t('footerPurchasePolicy')}</Link><Link className="ww-text-link" href="/chinh-sach/pricing-policy" target="_blank" rel="noopener noreferrer">{t('footerPricingPolicy')}</Link><Link className="ww-text-link" href="/chinh-sach/return-policy" target="_blank" rel="noopener noreferrer">{t('footerReturnPolicy48')}</Link><Link className="ww-text-link" href="/chinh-sach/rights-and-obligations" target="_blank" rel="noopener noreferrer">{t('footerRightsAndObligationsPolicy')}</Link></div>{form.error && <div className="ww-error" role="alert"><p>{errorText(form.error)}</p></div>}<Button type="submit" state={form.busy ? 'loading' : 'default'} disabled={!acceptedPolicy || uncertain || !quote.data || quote.loading || quote.fetching || cart.busy || benefitForm.busy || (quote.data.hasOrderItem && !member) || (member && addresses.loading)}>{t('createOrder')}</Button></form></div><div className="ww-checkout-summary-col"><BoneSkeleton name="store-checkout-summary" loading={quote.loading} fixture={<CartSummaryFixture />}>{quote.data && <CartSummary quote={quote.data} />}</BoneSkeleton></div></div>}</div></main>;
}
