'use client';
import Link from 'next/link';
import { Moon, Star, Sun, Globe, ShieldCheck, Truck, Clock, Sparkles } from 'lucide-react';
import { useLocale } from '@/features/account/AppProviders';
import { useStoreConfig } from './useStoreConfig';
import { useResource } from './useResource';
import { catalogApi } from '@/lib/api/catalog.api';
import { DeckCard } from '@/components/store/DeckCard';
import { StoreStates } from '@/components/store/StoreStates';
import { Reviews } from './CatalogPages';
import { Button } from '@/components/ui/Button';
export function HomePage() {
  const { locale, t } = useLocale(); const { config } = useStoreConfig();
  const products = useResource(() => catalogApi.products({ locale, limit: 3 }).then(r => r.data), `home:${locale}`);
  const reviews = useResource(async () => (await Promise.all((products.data ?? []).map(p => catalogApi.product(p.slug, locale)))).flatMap(r => r.data.reviews).filter(r => r.mediaUrls?.length).slice(0, 3), `home-reviews:${locale}:${products.data?.map(p => p.id).join(',')}`, !!products.data?.length);
  const categories = [['TAROT', 'tarot', Sun], ['ORACLE', 'oracle', Moon], ['LENORMAND', 'lenormand', Star], ['ACCESSORY', 'phu-kien', Sparkles]] as const;
  return <main className="ww-store-page ww-stack ww-home"><section className="ww-hero ww-panel"><div className="ww-section-head"><p className="ww-eyebrow">{t('homeEyebrow')}</p><span className="ww-success">{t('shippingShort')}</span></div><div className="ww-hero-grid"><div><h1>{t('heroTitle')}</h1><div className="ww-indent"><p className="ww-muted">{t('heroIntro')}</p><div className="ww-actions"><Link className="ww-button" href="/san-pham">{t('exploreDecks')} ↗</Link><Link className="ww-button" data-variant="secondary" href="/combo">{t('viewCombos')}</Link></div></div></div><div data-theme="dark" className="ww-riffle ww-media-frame"><p>{t('archive')}</p><div>{[[Sun, '0', 'foolCard'], [Star, 'XVII', 'starCard'], [Moon, 'XVIII', 'moonCard'], [Globe, 'XXI', 'worldCard']].map(([Icon, numeral, name]) => { const Symbol = Icon as typeof Sun; return <div className="ww-riffle-card" key={String(name)}><span>{String(numeral)}</span><Symbol size={28} strokeWidth={1} aria-hidden="true" /><span>{t(name as Parameters<typeof t>[0])}</span></div>; })}</div></div></div></section>
    <div className="ww-ticker"><span>{t('transparentSpecs')}</span><span>{t('shippingShort')}</span><span>SEPAY VIETQR</span><span>{t('support48')}</span></div>
    <section><div className="ww-section-head"><div><p className="ww-eyebrow">{t('portalsEyebrow')}</p><h2>{t('categoryExplore')}</h2></div><Link className="ww-text-link" href="/san-pham">{t('viewAll')} ↗</Link></div><div className="ww-portals">{categories.map(([code, slug, Icon], index) => <Link data-theme="dark" className="ww-portal ww-media-frame" key={code} href={`/san-pham?category=${slug}`}><span className="ww-portal-index tabular-nums">0{index + 1}</span><Icon className="ww-portal-art" size={84} strokeWidth={.75} aria-hidden="true" /><div className="ww-portal-copy"><h3>{t(code)}</h3><p>{config?.categories.find(c => c.code === code)?.productCount ?? '—'} {t('productsCount')}</p><span>↗</span></div></Link>)}</div></section>
    <div className="ww-trust">{[[ShieldCheck, 'authentic'], [Truck, 'shippingShort'], [Clock, 'reservation'], [Sparkles, 'vipForever']].map(([Icon, key], i) => { const Symbol = Icon as typeof Sun; return <div key={String(key)}><span className="ww-eyebrow">0{i + 1}</span><Symbol size={22} strokeWidth={1} aria-hidden="true" /><p>{t(key as Parameters<typeof t>[0])}</p></div>; })}</div>
    <section><div className="ww-section-head"><h2>{t('featured')}</h2><Link className="ww-text-link" href="/san-pham">{t('viewAll')} ↗</Link></div><StoreStates {...products} empty={products.data?.length === 0} /><div className="ww-product-grid">{products.data?.map(product => <DeckCard key={product.id} product={product} />)}</div></section>
    <Reviews reviews={reviews.data ?? []} /><section className="ww-b2b ww-panel"><div><p className="ww-eyebrow">{t('cooperation')}</p><h2>{t('b2bTitle')}</h2><p className="ww-muted">{t('b2bIntro')}</p></div><Button onClick={() => window.dispatchEvent(new Event('ww:open-chat'))}>{t('b2bAction')} ↗</Button></section>
  </main>;
}
