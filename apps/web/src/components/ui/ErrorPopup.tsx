'use client';
import Link from 'next/link';
import { useEffect, useState } from 'react';
import { usePathname, useRouter } from 'next/navigation';
import { AppError } from '@/lib/api/client';
import type { Address } from '@/types/auth.types';
import { useLocale } from '@/features/account/AppProviders';
import type { MessageKey } from '@/lib/i18n';
import { Modal } from './Modal';
import { Button } from './Button';
export function ErrorPopup({ error: supplied, onClose, addresses = [], onReplace, onOrderOnly }: {
  error?: AppError | null; onClose?: () => void; addresses?: Address[]; onReplace?: (id: string) => void; onOrderOnly?: () => void;
}) {
  const [globalError, setError] = useState<AppError | null>(null); const router = useRouter(); const pathname = usePathname() || '/'; const { t, errorText } = useLocale();
  const isAdminRoute = pathname === '/admin' || pathname.startsWith('/admin/');
  useEffect(() => {
    if (supplied !== undefined) return;
    const handler = (event: Event) => {
      const error = (event as CustomEvent<AppError>).detail;
      if (error.status === 503 && ['STORE_PAUSED', 'MAINTENANCE_MODE'].includes(error.code)) { router.push('/maintenance'); return; }
      if (error.status === 403 && error.code === 'AUTH_FORBIDDEN') { router.push('/forbidden'); return; }
      setError(error);
    };
    window.addEventListener('ww:api-error', handler); return () => window.removeEventListener('ww:api-error', handler);
  }, [router, supplied]);
  const error = supplied === undefined ? globalError : supplied;
  const close = () => { setError(null); onClose?.(); };
  const mapping: Record<string, [MessageKey, MessageKey]> = {
    CANCELLED_EXPIRED: ['expiredTitle', 'expiredBody'], ORDER_EXPIRED: ['expiredTitle', 'expiredBody'],
    INSUFFICIENT_STOCK: ['stockTitle', 'stockBody'], VOUCHER_EXCLUDED_SALE_ITEM: ['voucherTitle', 'voucherBody'],
    GUEST_ORDER_NOT_ALLOWED: ['guestTitle', 'guestBody'], ADDRESS_LIMIT_REACHED: ['addressTitle', 'addressBody'],
    NETWORK_ERROR: ['validationTitle', 'networkError'],
    EMAIL_DELIVERY_FAILED: ['serverError', 'emailDeliveryFailed'],
    EMAIL_NOT_CONFIGURED: ['serverError', 'emailDeliveryFailed'],
  };
  const copy = error ? mapping[error.code] : undefined;
  const fallbackTitle: MessageKey = error && (error.status >= 500 || error.code === 'INVALID_RESPONSE') ? 'serverError' : 'validationTitle';
  return <Modal open={!!error} title={t(copy?.[0] ?? fallbackTitle)} onClose={close} closeLabel={t('close')}>
    <p role="alert">{copy ? t(copy[1]) : errorText(error)}</p>
    {error?.retryAfter && <p className="tabular-nums">{t('rateLimit')} ({error.retryAfter})</p>}
    <div className="ww-actions">
      {error?.code === 'GUEST_ORDER_NOT_ALLOWED' && <><Link className="ww-button" href="/dang-nhap?next=%2Fthanh-toan" onClick={close}>{t('login')}</Link><Link className="ww-button" data-variant="secondary" href="/dang-ky" onClick={close}>{t('register')}</Link></>}
      {error?.status === 401 && <Link className="ww-button" href={isAdminRoute ? '/admin/dang-nhap' : '/dang-nhap'} onClick={close}>{t('login')}</Link>}
      {error?.code === 'INSUFFICIENT_STOCK' && <Link className="ww-button" href="/gio-hang" onClick={close}>{t('cart')}</Link>}
      {error?.code === 'ADDRESS_LIMIT_REACHED' && <>{addresses.map(address => <div key={address.id} className="min-w-0"><p className="break-words">{address.fullName} · {address.street}</p><Button variant="secondary" onClick={() => { onReplace?.(address.id); close(); }}>{t('selectAddress')}</Button></div>)}{onOrderOnly && <Button onClick={() => { onOrderOnly(); close(); }}>{t('orderOnly')}</Button>}</>}
      {!isAdminRoute && <Button variant="secondary" onClick={() => { close(); window.dispatchEvent(new Event('ww:open-chat')); }}>{t('support')}</Button>}
      <Button onClick={close}>{t('close')}</Button>
    </div>
  </Modal>;
}
