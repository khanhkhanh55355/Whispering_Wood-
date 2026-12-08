'use client';
import Link from 'next/link';
import type { Product, StockMode } from '@/types/catalog.types';
import { useLocale } from '@/features/account/AppProviders';
import { formatMoney } from '@/lib/format';
export function StockLabel({ mode, eta }: { mode: StockMode; eta?: string | null }) {
  const { t } = useLocale();
  return <span className="ww-stock" data-mode={mode}>{t(mode)}{eta && mode !== 'IN_STOCK' ? ` · ${eta}` : ''}</span>;
}
export function DeckCard({ product }: { product: Product }) {
  const { t, locale } = useLocale();
  const variant = product.variants.reduce<Product['variants'][number] | undefined>((best, item) => !best || item.effectivePrice < best.effectivePrice ? item : best, undefined);
  const cover = product.media.find(media => media.mediaType === 'IMAGE' && media.role === 'COVER') ?? product.media.find(media => media.mediaType === 'IMAGE');
  return <article className="ww-deck"><Link data-theme="dark" className="ww-deck-media" href={`/san-pham/${product.slug}`} aria-label={product.title}>
    {/* Product media comes from Cloudinary; preserve its original proportions. */}
    {/* eslint-disable-next-line @next/next/no-img-element */}
    <img src={cover?.url ?? '/assets/placeholders/deck-placeholder.png'} alt={product.title} width={480} height={560} loading="lazy" />
    {variant && <StockLabel mode={variant.stockMode} eta={variant.etaText} />}{variant?.isOnSale && <span className="ww-sale">{t('sale')}</span>}
  </Link><div className="ww-deck-body"><h3><Link href={`/san-pham/${product.slug}`}>{product.title}</Link></h3><p className="ww-muted">{product.shortSummary || [product.tarotSystem, product.publisher].filter(Boolean).join(' · ')}</p><div className="ww-price-row"><span className="ww-price tabular-nums">{variant ? formatMoney(variant.effectivePrice, locale) : '—'}{variant?.isOnSale && <del>{formatMoney(variant.price, locale)}</del>}</span><Link className="ww-text-link" href={`/san-pham/${product.slug}`}>{t('details')} ↗</Link></div></div></article>;
}
