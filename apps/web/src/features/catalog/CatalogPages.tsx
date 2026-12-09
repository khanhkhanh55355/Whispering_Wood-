'use client';
import Link from 'next/link';
import { usePathname, useRouter, useSearchParams } from 'next/navigation';
import { useMemo, useState } from 'react';
import { useAccount, useLocale } from '@/features/account/AppProviders';
import { useCart } from '@/features/cart/useCart';
import { useResource } from './useResource';
import { catalogApi } from '@/lib/api/catalog.api';
import { formatMoney } from '@/lib/format';
import { queryString } from '@/lib/api/client';
import type { CatalogFilters, ProductMedia, PublicReview } from '@/types/catalog.types';
import { DeckCard, StockLabel } from '@/components/store/DeckCard';
import { FilterSidebar } from '@/components/store/FilterSidebar';
import { DeckCompareTable } from '@/components/store/DeckCompareTable';
import { CountdownTimer } from '@/components/store/CountdownTimer';
import { StoreStates } from '@/components/store/StoreStates';
import { Button } from '@/components/ui/Button';
import { useAuthForm } from '@/features/account/useAuthForm';
export function CatalogPage() {
  const { locale, t } = useLocale(); const params = useSearchParams(); const router = useRouter();
  const query = Object.fromEntries(params) as Record<string, unknown>;
  for (const field of ['minPrice', 'maxPrice', 'page']) if (query[field]) query[field] = Number(query[field]);
  if (query.isOwnBrand) query.isOwnBrand = query.isOwnBrand === 'true';
  if (params.has('tags')) query.tags = params.getAll('tags').flatMap(value => value.split(',')).filter(Boolean);
  const resource = useResource(() => catalogApi.products({ ...query as CatalogFilters, locale, limit: 12 }), `products:${params}:${locale}`);
  const page = Number(params.get('page')) || 1; const total = resource.data?.meta?.total ?? 0;
  const changePage = (next: number) => { const q = new URLSearchParams(params); q.set('page', String(next)); router.push(`/san-pham?${q}`); };
  return <main className="ww-store-page"><div className="ww-section-head"><div><p className="ww-eyebrow">{t('catalogEyebrow')}</p><h1>{t('catalogTitle')}</h1></div><p className="tabular-nums">{total} {t('productsCount')}</p></div><div className="ww-catalog-layout"><FilterSidebar params={new URLSearchParams(params)} apply={data => { const next = new URLSearchParams(); for (const [key, value] of data) if (String(value).trim()) next.set(key, String(value).trim()); router.push(`/san-pham?${next}`); }} /><section aria-label={t('catalogTitle')}><StoreStates {...resource} empty={resource.data?.data.length === 0} /><div className="ww-product-grid">{resource.data?.data.map(product => <DeckCard key={product.id} product={product} />)}</div>{total > 12 && <div className="ww-pagination"><Button variant="secondary" disabled={page <= 1} onClick={() => changePage(page - 1)}>{t('previous')}</Button><span>{page} / {Math.ceil(total / 12)}</span><Button variant="secondary" disabled={page * 12 >= total} onClick={() => changePage(page + 1)}>{t('next')}</Button></div>}</section></div></main>;
}
export function MediaGallery({ media, title }: { media: ProductMedia[]; title: string }) {
  const [selected, setSelected] = useState(0); const { t } = useLocale();
  const item = media[selected] ?? media[0];
  return <div><div data-theme="dark" className="ww-gallery-main ww-media-frame">{item?.mediaType === 'VIDEO' ? <video key={item.url} src={item.url} controls preload="metadata" aria-label={t('flipVideo')} /> : <>
    {/* eslint-disable-next-line @next/next/no-img-element */}
    <img src={item?.url ?? '/assets/placeholders/deck-placeholder.png'} alt={`${title} · ${selected + 1}`} width={600} height={680} /></>}</div><div className="ww-thumbnails">{media.map((m, index) => <button data-theme="dark" className="ww-thumbnail" key={m.id} aria-label={`${m.mediaType === 'VIDEO' ? t('flipVideo') : t('image')} ${index + 1}`} aria-pressed={index === selected} onClick={() => setSelected(index)}>{m.mediaType === 'VIDEO' ? <span>▶</span> : <>
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src={m.url} alt="" width={72} height={88} loading="lazy" /></>}</button>)}</div></div>;
}
export function Reviews({ reviews }: { reviews: PublicReview[] }) {
  const { t } = useLocale();
  return <section className="ww-stack ww-panel"><h2>{t('reviews')}</h2>{reviews.length === 0 && <p className="ww-muted">{t('reviewsEmpty')}</p>}<div className="ww-product-grid">{reviews.map(review => <article className="ww-panel" key={review.id}><p className="ww-price">{review.rating}/5 · {review.authorName}</p><p>{review.comment}</p>{review.mediaUrls?.map(url => /\.(mp4|webm)(?:\?|$)/i.test(url) ? <video key={url} src={url} controls preload="metadata" /> : <a key={url} href={url} target="_blank" rel="noreferrer">
    {/* eslint-disable-next-line @next/next/no-img-element */}
    <img src={url} width={320} height={320} alt={t('reviewMedia')} loading="lazy" /></a>)}</article>)}</div></section>;
}
export function ProductPage({ slug }: { slug: string }) {
  const { locale, t, label, errorText } = useLocale(); const params = useSearchParams(); const router = useRouter(); const pathname = usePathname(); const cart = useCart(); const form = useAuthForm(); const { user } = useAccount(); const [stockRevision, setStockRevision] = useState(0);
  const resource = useResource(() => catalogApi.product(slug, locale).then(r => r.data), `product:${slug}:${locale}:${stockRevision}`);
  const product = resource.data; const selected = product?.variants.find(v => v.id === params.get('variant') || v.slug === params.get('variant')) ?? product?.variants[0];
  const media = useMemo(() => product?.media.filter(m => !m.variantId || m.variantId === selected?.id) ?? [], [product, selected?.id]);
  return <main className="ww-store-page ww-stack"><Link className="ww-text-link" href="/san-pham">← {t('catalogTitle')}</Link><StoreStates {...resource} />{product && selected && <><div className="ww-pdp-layout"><MediaGallery media={media} title={product.title} /><section className="ww-stack"><p className="ww-eyebrow">03 / {label(product.tarotSystem)} · {label(product.originCountry)}</p><h1>{product.title}</h1><p className="ww-muted">{product.titleEn} · {[product.author, product.publisher, product.illustrator].filter(Boolean).join(' · ')}</p><StockLabel mode={selected.stockMode} eta={selected.etaText} />{selected.isLimited && <p className="ww-price">{t('erp222')}</p>}<div className="ww-price-row"><span className="ww-price ww-price-large tabular-nums">{formatMoney(selected.effectivePrice, locale)}{selected.isOnSale && <del>{formatMoney(selected.price, locale)}</del>}</span><span className="ww-vip">+{Math.floor(selected.effectivePrice / 1000)} {t('estimatedPoints')}</span></div><p className="ww-muted">{t('pointsEstimateHint')}</p>{selected.isOnSale && selected.saleEndAt && <p>{t('saleEnds')} <CountdownTimer until={selected.saleEndAt} onExpire={() => setStockRevision(n => n + 1)} /></p>}<div className="ww-actions" role="group" aria-label={t('variant')}>{product.variants.map(v => <Button key={v.id} variant="secondary" aria-pressed={v.id === selected.id} onClick={() => { const q = new URLSearchParams(params); q.set('variant', v.slug); router.replace(`${pathname}?${q}`, { scroll: false }); }}>{locale === 'en' ? v.nameEn || v.nameVi : v.nameVi}</Button>)}</div><p>{product.shortSummary}</p><div className="ww-actions"><Button disabled={!cart.ready || cart.busy || selected.stockMode === 'OUT_OF_STOCK'} state={form.busy ? 'loading' : 'default'} onClick={() => { void form.run(async () => { await cart.add({ variantId: selected.id, quantity: 1, previousUnitPrice: selected.effectivePrice }); router.push('/thanh-toan'); }); }}>{t('buyNow')}</Button><Button variant="secondary" disabled={!cart.ready || cart.busy || selected.stockMode === 'OUT_OF_STOCK'} onClick={() => { void form.run(async () => { await cart.add({ variantId: selected.id, quantity: 1, previousUnitPrice: selected.effectivePrice }); form.setSuccess(t('addedToCart')); }); }}>{t('addToCart')}</Button><Button variant="secondary" onClick={() => window.dispatchEvent(new CustomEvent('ww:open-chat', { detail: { productId: product.id, productTitle: product.title, productSlug: product.slug } }))}>{t('askProduct')} ↗</Button></div>{!user && selected.stockMode !== 'IN_STOCK' && selected.stockMode !== 'OUT_OF_STOCK' && <Link href="/dang-nhap?next=/thanh-toan" className="ww-text-link">{t('orderLogin')}</Link>}{form.error && <p role="alert" className="ww-error">{errorText(form.error)}</p>}{cart.error && <StoreStates error={cart.error} retry={cart.refresh} />}{form.success && <p role="status">{form.success}</p>}</section></div><DeckCompareTable variants={product.variants} selected={selected.id} /><section className="ww-panel"><h2>{t('story')}</h2><p className="ww-prose">{product.storyMarkdown}</p>{product.freeGuidebookUrl && <a className="ww-text-link" href={product.freeGuidebookUrl} target="_blank" rel="noreferrer">{t('freeGuidebook')} ↗</a>}</section><Reviews reviews={product.reviews} /></>}</main>;
}
export function ComboPage({ slug }: { slug?: string }) {
  const { t, locale, errorText } = useLocale(); const params = useSearchParams(); const router = useRouter(); const page = Number(params.get('page')) || 1; const cart = useCart(); const form = useAuthForm();
  const list = useResource(() => catalogApi.combos({ page, limit: 12 }), `combos:${page}`, !slug);
  const detail = useResource(() => catalogApi.combo(slug!).then(r => r.data), `combo:${slug}`, !!slug);
  const combos = slug ? detail.data ? [detail.data] : [] : list.data?.data ?? [];
  return <main className="ww-store-page ww-stack"><header className="ww-section-head"><div><p className="ww-eyebrow">{t('comboEyebrow')}</p><h1>{t('combosTitle')}</h1></div></header><StoreStates {...(slug ? detail : list)} empty={!combos.length && !(slug ? detail.loading : list.loading)} /><div className={slug ? 'ww-stack' : 'ww-product-grid'}>{combos.map(combo => <article className={slug ? 'ww-pdp-layout' : 'ww-deck'} key={combo.id}><div data-theme="dark" className="ww-deck-media">
    {/* eslint-disable-next-line @next/next/no-img-element */}
    <img src={combo.coverUrl || '/assets/placeholders/deck-placeholder.png'} alt={combo.titleVi} width={480} height={560} loading="lazy" /><StockLabel mode={combo.effectiveStockMode} /></div><div className="ww-deck-body ww-stack"><h2><Link href={`/combo/${combo.slug}`}>{locale === 'en' ? combo.titleEn || combo.titleVi : combo.titleVi}</Link></h2><p>{combo.description}</p><p className="ww-price tabular-nums">{formatMoney(combo.comboPrice, locale)}</p>{slug ? <><ul>{combo.items.map(item => <li key={item.id}>{item.quantity} × <Link className="ww-text-link" href={`/san-pham/${item.variant.product.slug}?variant=${item.variant.slug}`}>{item.variant.product.titleVi} · {item.variant.nameVi}</Link>{item.variant.etaText && <span> · {item.variant.etaText}</span>}</li>)}</ul><p>{combo.showBuySeparately ? t('comboSeparate') : t('comboTogether')}</p><Button disabled={!cart.ready || cart.busy || combo.effectiveStockMode === 'OUT_OF_STOCK'} state={form.busy ? 'loading' : 'default'} onClick={() => { void form.run(async () => { await cart.add({ comboId: combo.id, quantity: 1, previousUnitPrice: combo.comboPrice }); form.setSuccess(t('addedToCart')); }); }}>{t('addToCart')}</Button></> : <Link className="ww-text-link" href={`/combo/${combo.slug}`}>{t('details')} ↗</Link>}</div></article>)}</div>{form.error && <p role="alert" className="ww-error">{errorText(form.error)}</p>}{form.success && <p role="status">{form.success}</p>}{!slug && (list.data?.meta?.total ?? 0) > 12 && <div className="ww-pagination"><Button disabled={page <= 1} onClick={() => router.push(`/combo${queryString({ page: page - 1 })}`)}>{t('previous')}</Button><span>{page}</span><Button disabled={page * 12 >= (list.data?.meta?.total ?? 0)} onClick={() => router.push(`/combo?page=${page + 1}`)}>{t('next')}</Button></div>}</main>;
}
