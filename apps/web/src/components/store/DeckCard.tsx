'use client';
import { useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { Heart } from 'lucide-react';
import type { Product, StockMode } from '@/types/catalog.types';
import { useLocale } from '@/features/account/AppProviders';
import { useWishlist } from '@/features/catalog/useWishlist';
import { resolveProductTitle } from '@/features/catalog/luxuryHelpers';
import { formatMoney } from '@/lib/format';
import { ProgressiveImage } from '@/components/ui/ProgressiveImage';

export function StockLabel({ mode, eta }: { mode: StockMode; eta?: string | null }) {
  const { t } = useLocale();
  return <span className="ww-stock" data-mode={mode}>{t(mode)}{eta && mode !== 'IN_STOCK' ? ` · ${eta}` : ''}</span>;
}

export function DeckCard({ product }: { product: Product }) {
  const { t, locale } = useLocale();
  const wishlist = useWishlist();
  const [hoverRevealed, setHoverRevealed] = useState(false);
  const [heartPop, setHeartPop] = useState(false);
  const popTimerRef = useRef<number | null>(null);
  const variant = product.variants.reduce<Product['variants'][number] | undefined>((best, item) => !best || item.effectivePrice < best.effectivePrice ? item : best, undefined);
  const images = product.media.filter(media => media.mediaType === 'IMAGE');
  const cover = images.find(media => media.role === 'COVER') ?? images[0];
  const secondary = images.find(media => media.id !== cover?.id && media.url !== cover?.url);
  const saved = wishlist.isSaved(product.id);

  useEffect(() => () => {
    if (popTimerRef.current !== null) window.clearTimeout(popTimerRef.current);
  }, []);

  const triggerHeartPop = () => {
    if (popTimerRef.current !== null) window.clearTimeout(popTimerRef.current);
    setHeartPop(true);
    popTimerRef.current = window.setTimeout(() => {
      setHeartPop(false);
      popTimerRef.current = null;
    }, 360);
  };

  const warmSecondary = () => {
    if (secondary && !hoverRevealed) setHoverRevealed(true);
  };

  const displayTitle = resolveProductTitle(product, locale);
  return (
    <article
      className="ww-deck"
      onMouseEnter={warmSecondary}
      onFocusCapture={warmSecondary}
    >
      <Link
        data-theme="dark"
        data-has-secondary={secondary && hoverRevealed ? 'true' : undefined}
        className="ww-deck-media"
        href={`/san-pham/${product.slug}`}
        aria-label={[displayTitle, variant && t(variant.stockMode), variant?.isOnSale && t('sale')].filter(Boolean).join(' · ')}
      >
        <ProgressiveImage
          className="ww-deck-img--primary"
          src={cover?.url ?? '/assets/placeholders/deck-placeholder.png'}
          cloudinaryWidth={640}
          alt={displayTitle}
          width={480}
          height={560}
          loading="lazy"
        />
        {secondary && hoverRevealed && (
          <ProgressiveImage
            className="ww-deck-img--secondary"
            src={secondary.url}
            cloudinaryWidth={640}
            alt=""
            aria-hidden="true"
            width={480}
            height={560}
            loading="lazy"
          />
        )}
        {variant && <StockLabel mode={variant.stockMode} eta={variant.etaText} />}
        {variant?.isOnSale && <span className="ww-sale">{t('sale')}</span>}
      </Link>
      <div className="ww-deck-body">
        <div className="ww-deck-head">
          <h3><Link href={`/san-pham/${product.slug}`}>{displayTitle}</Link></h3>
          <button
            type="button"
            className="ww-wishlist-btn"
            aria-label={saved ? t('wishlistSaved') : t('wishlistAdd')}
            aria-pressed={saved}
            data-pop={heartPop ? 'true' : undefined}
            disabled={wishlist.busyId === product.id}
            onClick={() => {
              if (!saved) triggerHeartPop();
              void wishlist.toggle(product.id);
            }}
          >
            <Heart size={16} fill={saved ? 'currentColor' : 'none'} aria-hidden="true" />
          </button>
        </div>
        <p className="ww-muted">{product.shortSummary || [product.tarotSystem, product.publisher].filter(Boolean).join(' · ')}</p>
        <div className="ww-price-row">
          <span className="ww-price tabular-nums">
            {variant ? formatMoney(variant.effectivePrice, locale) : '—'}
            {variant?.isOnSale && <del>{formatMoney(variant.price, locale)}</del>}
          </span>
          <Link className="ww-text-link" href={`/san-pham/${product.slug}`}>{t('details')} ↗</Link>
        </div>
      </div>
    </article>
  );
}
