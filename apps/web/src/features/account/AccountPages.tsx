'use client';
import Link from 'next/link';
import { useMemo, useState, type ReactNode } from 'react';
import { usePathname, useSearchParams, useRouter } from 'next/navigation';
import { useAccount, useLocale } from './AppProviders';
import { useAuthForm } from './useAuthForm';
import {
  MEMBER_ORDER_STATUS_GROUPS,
  fetchMemberOrdersByGroup,
  memberOrderStatusDetailKey,
  memberOrderStatusLabelKey,
  resolveMemberStatusGroup,
} from './memberOrderStatus';
import { useResource } from '@/features/catalog/useResource';
import { PLACEHOLDER_COVER_URL, buildMediaLookup, buildOwnedCollection, computeTierProgress } from '@/features/catalog/luxuryHelpers';
import { authApi } from '@/lib/api/auth.api';
import { supportApi } from '@/lib/api/support.api';
import { catalogApi } from '@/lib/api/catalog.api';
import { ordersApi } from '@/lib/api/orders.api';
import { useAttachments } from '@/features/support/useAttachments';
import type { Address, AddressInput } from '@/types/auth.types';
import type { Locale } from '@/types/common.types';
import type { OrderItem, OrderStatus } from '@/types/orders.types';
import { formatDate, formatMoney } from '@/lib/format';
import { StoreStates } from '@/components/store/StoreStates';
import { DeckCard } from '@/components/store/DeckCard';
import { SepayQrPanel } from '@/components/store/SepayQrPanel';
import { OrderView } from '@/components/store/OrderView';
import { Button } from '@/components/ui/Button';
import { Input } from '@/components/ui/Input';
import { Modal } from '@/components/ui/Modal';
import { ProgressiveImage } from '@/components/ui/ProgressiveImage';
import { MIN_BIRTHDAY, PHONE_PATTERN, failValidation, isValidPhone, optionalTrimmed, requireTrimmed, todayVn } from '@/lib/validation';

function useAccountMediaLookup(enabled: boolean, locale: Locale) {
  const catalog = useResource(
    async () => {
      const [products, combos] = await Promise.all([
        catalogApi.products({ limit: 100, locale }).then(r => r.data).catch(() => []),
        catalogApi.combos({ limit: 50 }).then(r => r.data).catch(() => []),
      ]);
      return { products, combos };
    },
    `account-media:${locale}`,
    enabled,
  );
  return useMemo(
    () => buildMediaLookup(catalog.data?.products ?? [], catalog.data?.combos ?? []),
    [catalog.data],
  );
}

export { OrderView };
export function AccountFrame({ title, children }: { title: string; children: ReactNode }) {
  const { user, loading } = useAccount();
  const { t } = useLocale();
  const pathname = usePathname() || '/tai-khoan';
  const tabs: [string, Parameters<typeof t>[0]][] = [
    ['', 'profile'],
    ['yeu-thich', 'wishlist'],
    ['dia-chi', 'addresses'],
    ['don-hang', 'orderHistory'],
    ['diem-thuong', 'points'],
    ['ho-tro', 'support'],
  ];
  return (
    <main className="ww-store-page ww-stack">
      <header className="ww-section-head">
        <div>
          <p className="ww-eyebrow">{t('accountEyebrow')}</p>
          <h1>{title}</h1>
        </div>
      </header>
      <nav className="ww-account-nav" aria-label={t('account')}>
        {tabs.map(([path, key]) => {
          const href = path ? `/tai-khoan/${path}` : '/tai-khoan';
          const active = path ? pathname === href || pathname.startsWith(`${href}/`) : pathname === '/tai-khoan';
          return (
            <Link
              key={path}
              className="ww-account-tab"
              href={href}
              data-active={active ? 'true' : undefined}
              aria-current={active ? 'page' : undefined}
            >
              {t(key)}
            </Link>
          );
        })}
      </nav>
      {loading ? (
        <StoreStates loading />
      ) : !user ? (
        <Link className="ww-button" href="/dang-nhap?next=/tai-khoan">{t('login')}</Link>
      ) : user.role !== 'MEMBER' ? (
        <Link className="ww-button" href="/admin">{t('account')}</Link>
      ) : (
        children
      )}
    </main>
  );
}
export function WishlistPage() {
  const { user } = useAccount();
  const { t, locale } = useLocale();
  const resource = useResource(() => authApi.wishlist(locale).then(r => r.data), `wishlist:${user?.id}:${locale}`, user?.role === 'MEMBER');
  return (
    <AccountFrame title={t('wishlist')}>
      <StoreStates loading={resource.loading} error={resource.error} retry={resource.retry} />
      {resource.data && resource.data.length === 0 && (
        <section className="ww-panel ww-stack">
          <p className="ww-muted">{t('wishlistEmpty')}</p>
          <Link className="ww-button" href="/san-pham">{t('exploreDecks')} ↗</Link>
        </section>
      )}
      {resource.data && resource.data.length > 0 && (
        <div className="ww-product-grid">
          {resource.data.map(product => <DeckCard key={product.id} product={product} />)}
        </div>
      )}
    </AccountFrame>
  );
}
import { GoogleSignIn } from "./AuthForm";
export function ProfilePage() {
  const { user, refresh } = useAccount();
  const { t, locale, label, errorText } = useLocale();
  const form = useAuthForm();
  const router = useRouter();
  const [confirmDelete, setConfirmDelete] = useState(false);
  const isMember = user?.role === 'MEMBER';
  const completedOrders = useResource(
    () => authApi.orders({ status: 'COMPLETED', limit: 50 }).then(r => r.data).catch(() => []),
    `profile-owned:${user?.id}`,
    isMember,
  );
  const mediaLookup = useAccountMediaLookup(isMember, locale);
  const ownedCollection = useMemo(
    () => buildOwnedCollection(completedOrders.data ?? [], mediaLookup),
    [completedOrders.data, mediaLookup],
  );
  const ownedTotalCount = useMemo(
    () => ownedCollection.reduce((sum, item) => sum + item.quantity, 0),
    [ownedCollection],
  );
  const tierProgress = user ? computeTierProgress(user.tier, user.lifetimePoints) : null;

  return (
    <AccountFrame title={t('profile')}>
      {user && tierProgress && (
        <>
          <section className="ww-member-card ww-panel" aria-label={t('memberCardEyebrow')}>
            <div className="ww-member-card-head">
              <div>
                <p className="ww-eyebrow">{t('memberCardEyebrow')}</p>
                <h2>{user.fullName}</h2>
                <p className="ww-muted">
                  {t('memberSince')} {formatDate(user.createdAt, locale)}
                </p>
              </div>
              <span className="ww-member-tier" data-vip={tierProgress.isVip ? 'true' : undefined}>
                {label(user.tier)}
              </span>
            </div>

            <div className="ww-member-metrics">
              <div>
                <span>{t('balance')}</span>
                <strong className="ww-price tabular-nums">{user.availablePoints}</strong>
              </div>
              <div>
                <span>{t('lifetimePoints')}</span>
                <strong className="tabular-nums">{user.lifetimePoints}</strong>
              </div>
              <div>
                <span>{t('memberOwnedDecks')}</span>
                <strong className="tabular-nums">{ownedTotalCount}</strong>
              </div>
            </div>

            <div className="ww-tier-progress">
              <div className="ww-tier-progress-head">
                <span>{t('memberVipProgressLabel')}</span>
                <span className="tabular-nums">
                  {new Intl.NumberFormat(locale).format(Math.min(user.lifetimePoints, tierProgress.threshold))} / {new Intl.NumberFormat(locale).format(tierProgress.threshold)}
                </span>
              </div>
              <div className="ww-tier-track" aria-hidden="true">
                <span className="ww-tier-fill" style={{ width: `${tierProgress.progressPct}%` }} />
              </div>
              <p className="ww-muted">
                {tierProgress.isVip
                  ? t('memberVipAchieved')
                  : t('memberVipRemaining').replace('{n}', new Intl.NumberFormat(locale).format(tierProgress.remainingPoints))}
              </p>
            </div>

            <p className="ww-member-birthday">
              {user.birthday
                ? t('memberBirthdayReady').replace('{date}', formatDate(user.birthday, locale))
                : t('memberBirthdayMissing')}
            </p>
          </section>

          <div className="ww-checkout-layout">
            <form
              key={user.id}
              className="ww-panel ww-stack"
              onSubmit={event => {
                event.preventDefault();
                const data = new FormData(event.currentTarget);
                void form.run(async () => {
                  const fullName = requireTrimmed(data.get('fullName'), 'Vui lòng nhập họ và tên.', 255);
                  const phone = optionalTrimmed(data.get('phone'));
                  if (phone && !isValidPhone(phone)) failValidation('Số điện thoại VN phải gồm 10 số (03/05/07/08/09).');
                  const birthday = optionalTrimmed(data.get('birthday'));
                  if (birthday && (birthday < MIN_BIRTHDAY || birthday > todayVn())) failValidation('Ngày sinh không hợp lệ.');
                  await authApi.updateProfile({ fullName, phone, ...(!user.birthday ? { birthday } : {}) });
                  await refresh();
                  form.setSuccess(t('saved'));
                });
              }}
            >
              <h2>{user.fullName} · {label(user.tier)}</h2>
              <p className="ww-price tabular-nums">{user.lifetimePoints} {t('lifetimePoints')}</p>
              <p>{user.email}</p>
              <Input label={t('fullName')} name="fullName" required defaultValue={user.fullName} maxLength={255} autoComplete="name" />
              <Input label={t('phone')} name="phone" type="tel" defaultValue={user.phone ?? ''} pattern={PHONE_PATTERN} maxLength={10} autoComplete="tel" />
              <Input label={t('birthday')} name="birthday" type="date" readOnly={!!user.birthday} hint={user.birthday ? t('birthdayLockedHint') : undefined} defaultValue={user.birthday?.slice(0, 10) ?? ''} min={MIN_BIRTHDAY} max={todayVn()} />
              <Button type="submit" state={form.busy ? 'loading' : 'default'}>{t('save')}</Button>
              {form.error && <p role="alert" className="ww-error">{errorText(form.error)}</p>}
              {form.success && <p role="status">{form.success}</p>}
            </form>
            <aside className="ww-panel ww-stack ww-profile-aside">
              <h2>{t('memberRewards')}</h2>
              <p className="ww-muted">{t('vipRule')}</p>
              <div className="ww-profile-shortcuts">
                <Link className="ww-text-link" href="/tai-khoan/diem-thuong">{t('points')} ↗</Link>
                <Link className="ww-text-link" href="/tai-khoan/dia-chi">{t('addresses')} ↗</Link>
                <Link className="ww-text-link" href="/tai-khoan/yeu-thich">{t('wishlist')} ↗</Link>
              </div>
              <div className="ww-profile-danger">
                <Button variant="secondary" onClick={() => setConfirmDelete(true)}>{t('deleteAccount')}</Button>
              </div>
            </aside>
          </div>

          <section className="ww-panel ww-stack ww-owned-shelf" aria-label={t('ownedCollectionTitle')}>
            <div className="ww-owned-head">
              <div>
                <h2>{t('ownedCollectionTitle')}</h2>
                <p className="ww-muted">{t('ownedCollectionHint')}</p>
              </div>
              <Link className="ww-text-link" href="/tai-khoan/don-hang">
                {t('orderHistory')} ↗
              </Link>
            </div>
            {ownedCollection.length === 0 ? (
              <div className="ww-stack">
                <p className="ww-muted">{t('ownedCollectionEmpty')}</p>
                <Link className="ww-text-link" href="/san-pham">
                  {t('exploreDecks')} ↗
                </Link>
              </div>
            ) : (
              <div className="ww-owned-grid">
                {ownedCollection.map(item => {
                  const mediaNode = (
                    <span className="ww-owned-cover" data-theme="dark">
                      <ProgressiveImage src={item.coverUrl} cloudinaryWidth={360} width={160} height={210} alt={item.productTitle} loading="lazy" />
                      {item.quantity > 1 && (
                        <span className="ww-owned-qty tabular-nums">
                          {t('ownedCollectionQty').replace('{n}', String(item.quantity))}
                        </span>
                      )}
                    </span>
                  );
                  return (
                    <article key={item.variantId} className="ww-owned-card">
                      {item.href ? (
                        <Link href={item.href} className="ww-owned-card-link">
                          {mediaNode}
                          <strong>{item.productTitle}</strong>
                          <span className="ww-muted">{item.variantName}</span>
                        </Link>
                      ) : (
                        <div className="ww-owned-card-link">
                          {mediaNode}
                          <strong>{item.productTitle}</strong>
                          <span className="ww-muted">{item.variantName}</span>
                        </div>
                      )}
                    </article>
                  );
                })}
              </div>
            )}
          </section>
        </>
      )}
      <Modal
        open={confirmDelete}
        onClose={() => {
          if (!form.busy) {
            form.clearError();
            setConfirmDelete(false);
          }
        }}
        title={t('deleteAccount')}
        closeLabel={t('close')}
      >
        <p>{t('deleteAccountHint')}</p>
        <p className="ww-muted">
          {t('deleteAccountGraceNote')}{' '}
          <Link className="ww-text-link" href="/tai-khoan/ho-tro" onClick={() => setConfirmDelete(false)}>
            {t('support')} ↗
          </Link>
        </p>
        <p className="ww-muted">{t('deleteGoogleHint')}</p>
        <GoogleSignIn onCredential={async googleIdToken => { await form.run(async () => { await authApi.deleteAccount({ googleIdToken }); await refresh(); router.replace('/'); }); }} />
        <form
          className="ww-stack"
          onSubmit={event => {
            event.preventDefault();
            const password = String(new FormData(event.currentTarget).get('password'));
            void form.run(async () => {
              await authApi.deleteAccount({ password });
              await refresh();
              router.replace('/');
            });
          }}
        >
          <Input label={t('password')} name="password" type="password" autoComplete="current-password" required maxLength={72} />
          <Button type="submit" state={form.busy ? 'loading' : 'default'}>{t('confirmDelete')}</Button>
          {form.error && <p role="alert" className="ww-error">{errorText(form.error)}</p>}
        </form>
      </Modal>
    </AccountFrame>
  );
}
export function AddressFields({ address }: { address?: Address }) {
  const { t } = useLocale();
  return <><div className="ww-form-grid">{(['fullName', 'phone', 'province', 'district', 'ward', 'street'] as const).map(key => <Input label={t(key === 'phone' ? 'phoneRequired' : key)} name={key} key={key} required defaultValue={address?.[key]} maxLength={key === 'phone' ? 10 : 255} {...(key === 'phone' ? { type: 'tel', pattern: PHONE_PATTERN, autoComplete: 'tel' } : {})} />)}</div><label className="ww-check"><input type="checkbox" name="isDefault" defaultChecked={address?.isDefault} />{t('defaultAddress')}</label></>;
}
export function AddressesPage() {
  const { t, errorText } = useLocale(); const { user } = useAccount(); const [revision, setRevision] = useState(0); const form = useAuthForm(); const modalForm = useAuthForm(); const [editing, setEditing] = useState<Address | null | undefined>(undefined);
  const resource = useResource(() => authApi.addresses().then(r => r.data), `addresses:${user?.id}:${revision}`, user?.role === 'MEMBER');
  const openModal = (target: Address | null) => { modalForm.clearError(); setEditing(target); };
  const closeModal = () => { if (!modalForm.busy) { modalForm.clearError(); setEditing(undefined); } };
  return <AccountFrame title={t('addresses')}><StoreStates loading={resource.loading} error={resource.error} retry={resource.retry} /><p className="tabular-nums">{resource.data?.length ?? 0}/3 · {t('addressLimitHint')}</p><div className="ww-product-grid">{resource.data?.map(address => <article className="ww-panel" key={address.id}><h2>{address.fullName}</h2><p>{address.phone}</p><p>{[address.street, address.ward, address.district, address.province].join(', ')}</p>{address.isDefault && <p className="ww-price">{t('defaultAddress')}</p>}<div className="ww-actions"><Button variant="secondary" onClick={() => openModal(address)}>{t('edit')}</Button><Button variant="secondary" disabled={form.busy} onClick={() => { void form.run(async () => { await authApi.deleteAddress(address.id); setRevision(n => n + 1); }); }}>{t('remove')}</Button></div></article>)}</div><Button disabled={!resource.data} onClick={() => openModal(null)}>{t('newAddress')}</Button>{form.error && <p className="ww-error" role="alert">{errorText(form.error)}</p>}<Modal open={editing !== undefined} onClose={closeModal} title={t(editing ? 'editAddress' : 'newAddress')} closeLabel={t('close')}><form key={editing?.id ?? 'new'} className="ww-stack" onSubmit={event => { event.preventDefault(); const data = new FormData(event.currentTarget); void modalForm.run(async () => { const body: AddressInput = { fullName: requireTrimmed(data.get('fullName'), 'Vui lòng nhập họ và tên.', 255), phone: requireTrimmed(data.get('phone'), 'Vui lòng nhập số điện thoại.', 10), province: requireTrimmed(data.get('province'), 'Vui lòng nhập tỉnh/thành phố.', 255), district: requireTrimmed(data.get('district'), 'Vui lòng nhập quận/huyện.', 255), ward: requireTrimmed(data.get('ward'), 'Vui lòng nhập phường/xã.', 255), street: requireTrimmed(data.get('street'), 'Vui lòng nhập địa chỉ đường.', 255), isDefault: data.get('isDefault') === 'on' }; if (!isValidPhone(body.phone)) failValidation('Số điện thoại VN phải gồm 10 số (03/05/07/08/09).'); if (editing) await authApi.updateAddress(editing.id, body); else await authApi.createAddress({ ...body, ...(data.get('replaceAddressId') ? { replaceAddressId: String(data.get('replaceAddressId')) } : {}) }); setEditing(undefined); setRevision(n => n + 1); }); }}><AddressFields address={editing ?? undefined} />{!editing && (resource.data?.length ?? 0) >= 3 && <label className="ww-field">{t('replaceAddress')}<select className="ww-input" name="replaceAddressId" required><option value="">{t('chooseAddress')}</option>{resource.data?.map(a => <option key={a.id} value={a.id}>{a.street}, {a.province}</option>)}</select></label>}{modalForm.error && <p role="alert" className="ww-error">{errorText(modalForm.error)}</p>}<Button type="submit" state={modalForm.busy ? 'loading' : 'default'}>{t('save')}</Button></form></Modal></AccountFrame>;
}
export const orderStatuses: OrderStatus[] = ['PENDING_PAYMENT', 'PENDING_RECONCILE', 'PAID', 'CONFIRMED', 'WAITING_RESTOCK', 'PACKING', 'SHIPPING', 'COMPLETED', 'CANCELLED_EXPIRED', 'CANCELLED_BY_USER', 'CANCELLED_BY_ADMIN', 'REFUNDED'];
export function OrdersPage() {
  const { user } = useAccount();
  const { t, locale } = useLocale();
  const params = useSearchParams();
  const router = useRouter();
  const statusGroup = resolveMemberStatusGroup(params.get('status'));
  const page = Number(params.get('page')) || 1;
  const isMember = user?.role === 'MEMBER';
  const orders = useResource(
    () => fetchMemberOrdersByGroup(statusGroup, page, 12),
    `my-orders:${user?.id}:${statusGroup ?? 'all'}:${page}`,
    isMember,
  );
  const mediaLookup = useAccountMediaLookup(isMember, locale);

  return (
    <AccountFrame title={t('orderHistory')}>
      <label className="ww-field">
        {t('status')}
        <select
          className="ww-input"
          value={statusGroup ?? ''}
          onChange={event => {
            const next = event.target.value;
            router.push(next ? `/tai-khoan/don-hang?status=${next}` : '/tai-khoan/don-hang');
          }}
        >
          <option value="">{t('all')}</option>
          {MEMBER_ORDER_STATUS_GROUPS.map(group => (
            <option key={group.key} value={group.key}>{t(group.labelKey)}</option>
          ))}
        </select>
      </label>
      <StoreStates loading={orders.loading} error={orders.error} retry={orders.retry} empty={orders.data?.data.length === 0} emptyMessage="ordersEmpty" />
      <div className="ww-stack">
        {orders.data?.data.map(order => {
          const previewItems = order.items.slice(0, 3);
          const extraCount = Math.max(0, order.items.length - previewItems.length);
          const statusDetailKey = memberOrderStatusDetailKey(order.status);
          return (
            <article className="ww-panel ww-cart-line" key={order.id}>
              <div className="ww-order-row-main">
                {previewItems.length > 0 && (
                  <div className="ww-order-thumbs" aria-hidden="true">
                    {previewItems.map(item => {
                      const cover =
                        (item.comboId ? mediaLookup.byComboId.get(item.comboId)?.coverUrl : undefined) ??
                        mediaLookup.byVariantId.get(item.variantId)?.coverUrl ??
                        PLACEHOLDER_COVER_URL;
                      return (
                        <span key={item.id} className="ww-order-thumb" data-theme="dark">
                          <ProgressiveImage src={cover} cloudinaryWidth={120} width={40} height={52} alt="" loading="lazy" />
                        </span>
                      );
                    })}
                    {extraCount > 0 && <span className="ww-order-thumb-more tabular-nums">+{extraCount}</span>}
                  </div>
                )}
                <div>
                  <Link className="ww-text-link tabular-nums" href={`/tai-khoan/don-hang/${order.orderCode}`}>{order.orderCode} ↗</Link>
                  <p>{formatDate(order.createdAt, locale)} · {t(memberOrderStatusLabelKey(order.status))}</p>
                  {statusDetailKey && (
                    <p className="ww-muted ww-order-status-note">
                      {t('orderStatusDetailNote')}: {t(statusDetailKey)}
                    </p>
                  )}
                  {order.expectedEtaText && <p className="ww-muted">{order.expectedEtaText}</p>}
                </div>
              </div>
              <span className="ww-price tabular-nums">{formatMoney(order.finalAmount, locale)}</span>
              <Link className="ww-button" data-variant="secondary" href={`/tai-khoan/don-hang/${order.orderCode}`} aria-label={`${t('viewOrderStatus')} ${order.orderCode}`}>
                {t('viewOrderStatus')} ↗
              </Link>
            </article>
          );
        })}
      </div>
      {(orders.data?.meta?.total ?? 0) > 12 && (
        <div className="ww-pagination">
          <Button disabled={page <= 1} onClick={() => router.push(`/tai-khoan/don-hang?page=${page - 1}${statusGroup ? `&status=${statusGroup}` : ''}`)}>{t('previous')}</Button>
          <span>{page}</span>
          <Button disabled={page * 12 >= (orders.data?.meta?.total ?? 0)} onClick={() => router.push(`/tai-khoan/don-hang?page=${page + 1}${statusGroup ? `&status=${statusGroup}` : ''}`)}>{t('next')}</Button>
        </div>
      )}
    </AccountFrame>
  );
}
export function OrderPage({ code }: { code: string }) {
  const { user } = useAccount(); const { t, label } = useLocale(); const order = useResource(() => ordersApi.detail(code).then(r => r.data), `my-order:${user?.id}:${code}`, user?.role === 'MEMBER');
  const ledger = useResource(async () => { let page = 1; const rows = []; while (true) { const result = (await authApi.points({ page, limit: 100 })).data; rows.push(...result.transactions.filter(tx => tx.orderId === order.data?.id)); if (result.transactions.length < 100) break; page++; } return rows; }, `order-ledger:${user?.id}:${order.data?.id}`, !!order.data && user?.role === 'MEMBER');
  return <AccountFrame title={t('orderDetails')}><StoreStates loading={order.loading} error={order.error} retry={order.retry} />{order.data && <><OrderView order={order.data} refresh={order.retry} />{order.data.status === 'PENDING_PAYMENT' && <SepayQrPanel initial={order.data} />}<section className="ww-panel ww-stack"><h2>{t('pointsBreakdown')}</h2><p>{t('refundPointsHint')}</p><StoreStates loading={ledger.loading} error={ledger.error} retry={ledger.retry} />{ledger.data?.map(tx => <p key={tx.id}>{label(tx.type)} · {tx.points > 0 ? '+' : ''}{tx.points} · {tx.note && label(tx.note, 'pointChange')}</p>)}</section>{order.data.status === 'COMPLETED' && <ReviewForm items={order.data.items} />}</>}</AccountFrame>;
}
function ReviewForm({ items }: { items: OrderItem[] }) {
  const { t, locale, errorText } = useLocale(); const form = useAuthForm(); const attachments = useAttachments(); const [index, setIndex] = useState(0); const item = items[index];
  const product = useResource(async () => (await catalogApi.products({ q: item.productTitle, limit: 100, locale })).data.find(p => p.variants.some(v => v.id === item.variantId)), `review-product:${item?.variantId}:${locale}`, !!item);
  if (form.success || ["REVIEW_ALREADY_EXISTS", "REVIEW_PURCHASE_REQUIRED"].includes(form.error?.code ?? "")) return <p role="status">{form.success || errorText(form.error)}</p>;
  return <section className="ww-panel ww-stack"><h2>{t('writeReview')}</h2><label className="ww-field">{t('product')}<select className="ww-input" value={index} onChange={e => { setIndex(Number(e.target.value)); attachments.clear(); }}>{items.map((it, i) => <option key={it.id} value={i}>{it.productTitle}</option>)}</select></label><StoreStates loading={product.loading} error={product.error} retry={product.retry} /><form className="ww-stack" onSubmit={event => { event.preventDefault(); if (!product.data) return; const data = new FormData(event.currentTarget); void form.run(async () => { const comment = requireTrimmed(data.get('comment'), 'Vui lòng nhập nội dung đánh giá.', 5000); await catalogApi.review(product.data!.id, { rating: Number(data.get('rating')), comment, mediaUrls: attachments.files.map(f => f.url) }); attachments.clear(); form.setSuccess(t('reviewSent')); }); }}><label className="ww-field">{t('rating')}<select className="ww-input" name="rating" defaultValue="5">{[5, 4, 3, 2, 1].map(n => <option key={n} value={n}>{n}/5</option>)}</select></label><label className="ww-field">{t('reviewComment')}<textarea name="comment" className="ww-input" required maxLength={5000} rows={4} /></label><Input label={t('attachment')} type="file" multiple accept="image/jpeg,image/png,image/webp,video/mp4,video/webm" disabled={!product.data || attachments.uploading || attachments.files.length >= 5} onChange={event => { const input = event.currentTarget; void form.run(async () => { await attachments.upload(input.files, { purpose: 'review', productId: product.data!.id }); input.value = ''; }); }} />{attachments.files.map(file => <Button variant="secondary" key={file.url} onClick={() => attachments.remove(file.url)}>{t('removeFile')} · {file.name}</Button>)}<Button type="submit" disabled={!product.data || attachments.uploading} state={form.busy ? 'loading' : 'default'}>{t('sendReview')}</Button>{form.error && <p className="ww-error" role="alert">{errorText(form.error)}</p>}{form.success && <p role="status">{form.success}</p>}</form></section>;
}
export function PointsPage() {
  const { user } = useAccount(); const { t, locale, label } = useLocale(); const [page, setPage] = useState(1);
  const points = useResource(() => authApi.points({ page, limit: 24 }).then(r => r.data), `points:${user?.id}:${page}`, user?.role === 'MEMBER');
  return <AccountFrame title={t('points')}><StoreStates loading={points.loading} error={points.error} retry={points.retry} />{points.data && <><div className="ww-trust"><div><p>{t('balance')}</p><strong className="ww-price">{points.data.availablePoints}</strong></div><div><p>{t('lifetimePoints')}</p><strong>{points.data.lifetimePoints}</strong></div><div><p>{t('tier')}</p><strong>{label(points.data.tier)}</strong></div></div><p>{t('vipRule')}</p><div className="ww-stack">{!points.data.transactions.length && <p className="ww-notice">{t('pointsEmpty')}</p>}{points.data.transactions.map(tx => <article className="ww-panel" key={tx.id}><p className="tabular-nums">{tx.points > 0 ? '+' : ''}{tx.points} · {label(tx.type)}</p><p>{tx.note && label(tx.note, 'pointChange')}</p><time>{formatDate(tx.createdAt, locale, true)}</time></article>)}</div><div className="ww-pagination"><Button disabled={page === 1} onClick={() => setPage(n => n - 1)}>{t('previous')}</Button><span>{page}</span><Button disabled={points.data.transactions.length < 24} onClick={() => setPage(n => n + 1)}>{t('next')}</Button></div></>}</AccountFrame>;
}
export function SupportPage() {
  const { t, label, errorText } = useLocale(); const form = useAuthForm(); const attachments = useAttachments(); const [code, setCode] = useState(''); const [revision, setRevision] = useState(0); const { user } = useAccount();
  const messages = useResource(async () => { let batch = (await supportApi.ticketMessages(code, { limit: 100 })).data; let all = batch; while (batch.length === 100) { batch = (await supportApi.ticketMessages(code, { limit: 100, before: batch[0].id })).data; all = [...batch, ...all]; } return all; }, `ticket:${user?.id}:${code}:${revision}`, !!code && user?.role === 'MEMBER');
  return <AccountFrame title={t('support')}><section className="ww-panel ww-stack"><p>{t('supportAccountHint')}</p><Link className="ww-text-link" href="/tai-khoan/don-hang">{t('orderHistory')} ↗</Link><Button variant="secondary" onClick={() => window.dispatchEvent(new Event('ww:open-chat'))}>{t('support')}</Button><form className="ww-inline-form" onSubmit={event => { event.preventDefault(); const trimmed = String(new FormData(event.currentTarget).get('ticketCode')).trim(); if (!trimmed) return; attachments.clear(); setCode(trimmed); }}><Input label={t('ticketCode')} name="ticketCode" required maxLength={255} /><Button type="submit">{t('openTicket')}</Button></form></section>{code && <section className="ww-panel ww-stack"><StoreStates loading={messages.loading} error={messages.error} retry={messages.retry} /><Button variant="secondary" onClick={() => setRevision(n => n + 1)}>{t('refresh')}</Button>{messages.data?.map(message => <article className="ww-message" key={message.id}><p>{label(message.senderType)} · {message.body}</p>{message.attachments?.map((url, i) => <a key={url} href={url} target="_blank" rel="noreferrer">{t('attachment')} {i + 1}</a>)}</article>)}{messages.data && <form className="ww-stack" onSubmit={event => { event.preventDefault(); const element = event.currentTarget; void form.run(async () => { const body = requireTrimmed(new FormData(element).get('body'), 'Vui lòng nhập nội dung tin nhắn.', 5000); await supportApi.sendTicket(code, { body, attachments: attachments.files.map(file => file.url) }); attachments.clear(); setRevision(n => n + 1); element.reset(); }); }}><label className="ww-field">{t('message')}<textarea className="ww-input" name="body" rows={3} required maxLength={5000} /></label><Input label={t('attachment')} type="file" multiple accept="image/jpeg,image/png,image/webp,video/mp4,video/webm" disabled={!messages.data?.[0]?.conversationId || attachments.uploading || attachments.files.length >= 5 || messages.data.reduce((sum, message) => sum + (message.attachments?.length ?? 0), 0) + attachments.files.length >= 10} onChange={event => { const input = event.currentTarget; void form.run(async () => { await attachments.upload(input.files, { conversationId: messages.data![0].conversationId }, undefined, Math.min(5, Math.max(0, 10 - messages.data!.reduce((sum, message) => sum + (message.attachments?.length ?? 0), 0)))); input.value = ''; }); }} />{attachments.files.map(file => <Button variant="secondary" key={file.url} onClick={() => attachments.remove(file.url)}>{t('removeFile')} · {file.name}</Button>)}<Button type="submit" disabled={attachments.uploading} state={form.busy ? 'loading' : 'default'}>{t('sendReply')}</Button>{form.error && <p role="alert" className="ww-error">{errorText(form.error)}</p>}</form>}</section>}</AccountFrame>;
}
