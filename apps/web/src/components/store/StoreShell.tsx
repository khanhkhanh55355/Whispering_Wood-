'use client';
import Link from 'next/link';
import { useEffect, type ReactNode } from 'react';
import { Search, ShoppingBag } from 'lucide-react';
import { useAccount, useLocale } from '@/features/account/AppProviders';
import { useCartCount } from '@/features/cart/useCartCount';
import { useStoreConfig } from '@/features/catalog/useStoreConfig';
import { getDictionary } from '@/lib/i18n';
import { ThemeToggle } from '@/components/ui/ThemeToggle';
import { LocaleSwitcher } from '@/components/ui/LocaleSwitcher';
import { Button } from '@/components/ui/Button';
import { FloatingLiveChatWidget } from '@/components/support/FloatingLiveChatWidget';
export function StoreShell({ children }: { children: ReactNode }) {
  const { user, loading, logout } = useAccount(); const { t, locale } = useLocale(); const count = useCartCount(); const { config } = useStoreConfig();
  const nav = getDictionary(locale).nav;
  const categories = [['tarot', nav.tarot], ['oracle', nav.oracle], ['lenormand', nav.lenormand], ['phu-kien', nav.accessory], ['khac', nav.other]];
  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    if (params.get('support') === '1') { window.dispatchEvent(new Event('ww:open-chat')); params.delete('support'); window.history.replaceState(null, '', `${window.location.pathname}${params.size ? `?${params}` : ''}`); }
  }, []);
  return <div className="ww-shell"><a href="#store-content" className="ww-skip">{t('skip')}</a><div className="ww-topline">{t('shippingStrip')}</div>
    <header className="ww-header"><div className="ww-header-inner">
      <form className="ww-search" action="/san-pham" role="search"><input className="ww-input" type="search" name="q" aria-label={t('search')} placeholder={t('search')} maxLength={255} /><Button type="submit" variant="secondary" aria-label={t('search')}><Search size={18} aria-hidden="true" /></Button></form>
      <Link className="ww-brand" href="/">Whispering Woods</Link>
      <div className="ww-utilities"><LocaleSwitcher /><ThemeToggle compact />
        {loading ? <span className="ww-muted">{t('loading')}</span> : user ? <><Link className="ww-button" data-variant="secondary" href={user.role === 'MEMBER' ? '/tai-khoan' : '/admin'}>{t('account')}</Link><Button variant="secondary" onClick={() => { void logout(); }}>{t('logout')}</Button></> : <Link className="ww-button" data-variant="secondary" href="/dang-nhap">{t('login')}</Link>}
        <Link href="/gio-hang" className="ww-button tabular-nums"><ShoppingBag size={18} aria-hidden="true" />{t('cart')} ({count ?? '—'})</Link>
      </div></div><nav className="ww-nav" aria-label={t('search')}>{categories.map(([slug, label]) => <Link key={slug} href={`/san-pham?category=${slug}`}>{label}</Link>)}<Link href="/combo">{t('erp111')}</Link><Link href="/tra-cuu-don">{t('lookup')}</Link></nav>
    </header>
    {config?.isMaintenanceMode && <aside role="status" className="ww-topline">{config.maintenanceMessage || t('maintenance')} <Link className="ww-button" href="/maintenance">{t('maintenance')}</Link></aside>}
    <div id="store-content" className="flex-1">{children}</div>
    <footer className="ww-footer"><div className="ww-footer-inner"><div><p>{t('storeIntro')}</p><p className="ww-muted mt-4 text-sm">{t('disclaimer')}</p></div><div><h2 className="text-2xl">{t('policies')}</h2><div className="flex flex-wrap gap-x-5"><Link href="/chinh-sach/purchase-policy">{t('purchasePolicy')}</Link><Link href="/chinh-sach/return-policy">{t('returnPolicy')}</Link><Link href="/chinh-sach/privacy-policy">{t('privacyPolicy')}</Link></div><div className="ww-actions">{config?.b2bHotline && <a href={`tel:${config.b2bHotline.replace(/[^+\d]/g, '')}`} className="tabular-nums">{config.b2bHotline}</a>}{config?.messengerPageUrl && <a href={config.messengerPageUrl} target="_blank" rel="noreferrer">{t('messenger')}</a>}</div></div></div><div className="ww-footer-wordmark">WHISPERING WOODS</div></footer>
    <FloatingLiveChatWidget messengerUrl={config?.messengerPageUrl} />
  </div>;
}
