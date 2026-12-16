'use client';
import Link from 'next/link';
import { usePathname, useRouter, useSearchParams } from 'next/navigation';
import { useEffect, useMemo, useRef, useState } from 'react';
import { ChevronLeft, ChevronRight, Expand, Heart, LayoutGrid, List, Minus, Plus, Star, X } from 'lucide-react';
import { useAccount, useLocale } from '@/features/account/AppProviders';
import { useCart } from '@/features/cart/useCart';
import { useResource } from './useResource';
import { useWishlist } from './useWishlist';
import { readRecentlyViewed, recordRecentlyViewed, type RecentlyViewedItem } from './recentlyViewed';
import { resolveCoverMedia } from './luxuryHelpers';
import { renderPolicyMarkdown } from './PolicyContent';
import { catalogApi } from '@/lib/api/catalog.api';
import { formatMoney } from '@/lib/format';
import { queryString } from '@/lib/api/client';
import type { CatalogFilters, CatalogVariant, ProductDetail, ProductMedia, PublicReview } from '@/types/catalog.types';
import { DeckCard, StockLabel } from '@/components/store/DeckCard';
import { FilterSidebar } from '@/components/store/FilterSidebar';
import { DeckCompareTable } from '@/components/store/DeckCompareTable';
import { CountdownTimer } from '@/components/store/CountdownTimer';
import { StoreStates } from '@/components/store/StoreStates';
import { Button } from '@/components/ui/Button';
import { Input } from '@/components/ui/Input';
import { BoneSkeleton } from '@/components/ui/BoneSkeleton';
import { DeckGridFixture, PdpFixture } from '@/components/ui/SkeletonFixtures';
import { ProgressiveImage } from '@/components/ui/ProgressiveImage';
import { emitToast } from '@/lib/toast';
import { useAuthForm } from '@/features/account/useAuthForm';
import { resolveCategoryMessageKey } from './categoryNav';
import { isValidEmail } from '@/lib/validation';

const CATALOG_LIMITS = [12, 24, 48] as const;
const CATALOG_SORTS = ['newest', 'bestselling', 'price_asc', 'price_desc'] as const;

export function CatalogPage() {
  const { locale, t, label } = useLocale();
  const params = useSearchParams();
  const router = useRouter();
  const [view, setView] = useState<'grid' | 'list'>('grid');

  const rawLimit = Number(params.get('limit'));
  const limit = CATALOG_LIMITS.includes(rawLimit as (typeof CATALOG_LIMITS)[number]) ? rawLimit : 12;
  const rawSort = params.get('sort') ?? 'newest';
  const sort = CATALOG_SORTS.includes(rawSort as (typeof CATALOG_SORTS)[number]) ? rawSort : 'newest';

  const query = Object.fromEntries(params) as Record<string, unknown>;
  for (const field of ['minPrice', 'maxPrice', 'page', 'limit']) if (query[field]) query[field] = Number(query[field]);
  for (const flag of ['isOwnBrand', 'onSale', 'hasEdgeFinish']) if (query[flag] !== undefined) query[flag] = query[flag] === 'true';
  if (params.has('tags')) query.tags = params.getAll('tags').flatMap(value => value.split(',')).filter(Boolean);

  const resource = useResource(
    () => catalogApi.products({ ...(query as CatalogFilters), locale, limit }),
    `products:${params}:${locale}:${limit}`,
    true,
    { keepPreviousData: true },
  );
  const page = Number(params.get('page')) || 1;
  const total = resource.data?.meta?.total ?? 0;
  const categoryKey = resolveCategoryMessageKey(params.get('category'));
  const heading = categoryKey ? `${t('productsNav')} / ${t(categoryKey)}` : t('productsNav');

  const updateToolbarParam = (key: 'sort' | 'limit', value: string) => {
    const next = new URLSearchParams(params);
    next.set(key, value);
    next.delete('page');
    router.push(`/san-pham?${next}`);
  };

  const togglePreset = (key: string, value: string) => {
    const next = new URLSearchParams(params);
    if (next.get(key) === value) next.delete(key);
    else next.set(key, value);
    next.delete('page');
    router.push(`/san-pham${next.size ? `?${next}` : ''}`);
  };

  const removeFilter = (key: string) => {
    const next = new URLSearchParams(params);
    next.delete(key);
    next.delete('page');
    router.push(`/san-pham${next.size ? `?${next}` : ''}`);
  };

  const clearAllFilters = () => {
    const next = new URLSearchParams();
    if (params.get('sort')) next.set('sort', params.get('sort')!);
    if (params.get('limit')) next.set('limit', params.get('limit')!);
    router.push(`/san-pham${next.size ? `?${next}` : ''}`);
  };

  const changePage = (nextPage: number) => {
    const q = new URLSearchParams(params);
    q.set('page', String(nextPage));
    router.push(`/san-pham?${q}`);
  };

  const activeChips: { key: string; text: string }[] = [];
  if (params.get('q')) activeChips.push({ key: 'q', text: `“${params.get('q')}”` });
  if (params.get('category')) activeChips.push({ key: 'category', text: categoryKey ? t(categoryKey) : label(params.get('category')!) });
  if (params.get('system')) activeChips.push({ key: 'system', text: label(params.get('system')!) });
  if (params.get('stockMode')) activeChips.push({ key: 'stockMode', text: label(params.get('stockMode')!) });
  if (params.get('originCountry')) activeChips.push({ key: 'originCountry', text: params.get('originCountry')! });
  if (params.get('level')) activeChips.push({ key: 'level', text: label(params.get('level')!) });
  if (params.get('onSale') === 'true') activeChips.push({ key: 'onSale', text: t('filterOnSale') });
  if (params.get('hasEdgeFinish') === 'true') activeChips.push({ key: 'hasEdgeFinish', text: t('filterGilded') });
  if (params.get('minPrice')) activeChips.push({ key: 'minPrice', text: `≥ ${formatMoney(Number(params.get('minPrice')), locale)}` });
  if (params.get('maxPrice')) activeChips.push({ key: 'maxPrice', text: `≤ ${formatMoney(Number(params.get('maxPrice')), locale)}` });
  if (params.get('tags')) activeChips.push({ key: 'tags', text: `#${params.getAll('tags').join(', ')}` });

  const presets = [
    { key: 'stockMode', value: 'IN_STOCK', label: t('presetInStock') },
    { key: 'level', value: 'BEGINNER', label: t('presetBeginner') },
    { key: 'hasEdgeFinish', value: 'true', label: t('presetGilded') },
    { key: 'onSale', value: 'true', label: t('presetOnSale') },
  ] as const;

  const breadcrumbJsonLd = {
    '@context': 'https://schema.org',
    '@type': 'BreadcrumbList',
    itemListElement: [
      { '@type': 'ListItem', position: 1, name: t('home'), item: '/' },
      { '@type': 'ListItem', position: 2, name: heading, item: '/san-pham' },
    ],
  };

  return (
    <main className="ww-store-page">
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(breadcrumbJsonLd) }} />
      <div className="ww-section-head">
        <div>
          <h1>{heading}</h1>
        </div>
        <div className="ww-catalog-toolbar">
          <p className="ww-catalog-count tabular-nums">
            {total} {t('productsCount')}
          </p>
          <select
            name="sort"
            className="ww-input ww-toolbar-select"
            aria-label={t('sort')}
            value={sort}
            onChange={event => updateToolbarParam('sort', event.target.value)}
          >
            {CATALOG_SORTS.map(value => (
              <option key={value} value={value}>
                {t(value)}
              </option>
            ))}
          </select>
          <label className="ww-toolbar-show">
            <span>{t('perPage')}:</span>
            <select
              name="limit"
              className="ww-input ww-toolbar-select ww-toolbar-limit tabular-nums"
              aria-label={t('perPage')}
              value={String(limit)}
              onChange={event => updateToolbarParam('limit', event.target.value)}
            >
              {CATALOG_LIMITS.map(size => (
                <option key={size} value={size}>
                  {size}
                </option>
              ))}
            </select>
          </label>
          <div className="ww-view-switch" role="group" aria-label={t('gridView')}>
            <button
              type="button"
              className="ww-view-btn"
              aria-label={t('gridView')}
              aria-pressed={view === 'grid'}
              onClick={() => setView('grid')}
            >
              <LayoutGrid size={18} aria-hidden="true" />
            </button>
            <button
              type="button"
              className="ww-view-btn"
              aria-label={t('listView')}
              aria-pressed={view === 'list'}
              onClick={() => setView('list')}
            >
              <List size={18} aria-hidden="true" />
            </button>
          </div>
        </div>
      </div>

      <div className="ww-preset-strip" role="group" aria-label={t('filters')}>
        {presets.map(preset => {
          const active = params.get(preset.key) === preset.value;
          return (
            <button
              key={`${preset.key}:${preset.value}`}
              type="button"
              className="ww-preset-btn"
              aria-pressed={active}
              onClick={() => togglePreset(preset.key, preset.value)}
            >
              {preset.label}
            </button>
          );
        })}
      </div>

      {activeChips.length > 0 && (
        <div className="ww-active-chips" role="region" aria-label={t('filters')}>
          {activeChips.map(chip => (
            <button
              key={chip.key}
              type="button"
              className="ww-active-chip"
              aria-label={`${t('removeFilter')}: ${chip.text}`}
              onClick={() => removeFilter(chip.key)}
            >
              <span>{chip.text}</span>
              <X size={13} aria-hidden="true" />
            </button>
          ))}
          <button type="button" className="ww-text-link ww-clear-chips" onClick={clearAllFilters}>
            {t('clearAllFilters')}
          </button>
        </div>
      )}

      <div className="ww-catalog-layout">
        <FilterSidebar
          params={new URLSearchParams(params)}
          apply={data => {
            const next = new URLSearchParams();
            for (const [key, value] of data) if (String(value).trim()) next.set(key, String(value).trim());
            router.push(`/san-pham?${next}`);
          }}
        />
        <section aria-label={heading}>
          <StoreStates
            error={resource.error}
            retry={resource.retry}
            empty={resource.data?.data.length === 0}
          />
          <div className="ww-soft-refresh" data-fetching={resource.fetching ? 'true' : undefined}>
            {resource.fetching && <span className="ww-refresh-bar" aria-hidden="true" />}
            <div className="ww-soft-refresh-body">
              <BoneSkeleton name="store-catalog-grid" loading={resource.loading} fixture={<DeckGridFixture count={6} />}>
                <div className="ww-product-grid" data-view={view}>
                  {resource.data?.data.map(product => (
                    <DeckCard key={product.id} product={product} />
                  ))}
                </div>
              </BoneSkeleton>
            </div>
          </div>
          {total > limit && (
            <div className="ww-pagination">
              <Button variant="secondary" disabled={page <= 1} onClick={() => changePage(page - 1)}>
                {t('previous')}
              </Button>
              <span className="tabular-nums">
                {page} / {Math.ceil(total / limit)}
              </span>
              <Button variant="secondary" disabled={page * limit >= total} onClick={() => changePage(page + 1)}>
                {t('next')}
              </Button>
            </div>
          )}
        </section>
      </div>
    </main>
  );
}

export function MediaGallery({ media, title }: { media: ProductMedia[]; title: string }) {
  const [selected, setSelected] = useState(0);
  const [zoomed, setZoomed] = useState(false);
  const [lightboxOpen, setLightboxOpen] = useState(false);
  const { t } = useLocale();
  const safeIndex = selected < media.length ? selected : 0;
  const item = media[safeIndex] ?? media[0];
  const isImage = item?.mediaType !== 'VIDEO';

  useEffect(() => {
    if (!lightboxOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setLightboxOpen(false);
      else if (e.key === 'ArrowRight' && media.length > 1) setSelected(i => (i + 1) % media.length);
      else if (e.key === 'ArrowLeft' && media.length > 1) setSelected(i => (i - 1 + media.length) % media.length);
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [lightboxOpen, media.length]);

  const updateOrigin = (event: React.MouseEvent<HTMLDivElement>) => {
    const rect = event.currentTarget.getBoundingClientRect();
    const x = Math.max(0, Math.min(100, ((event.clientX - rect.left) / Math.max(1, rect.width)) * 100));
    const y = Math.max(0, Math.min(100, ((event.clientY - rect.top) / Math.max(1, rect.height)) * 100));
    event.currentTarget.style.setProperty('--zx', `${x.toFixed(1)}%`);
    event.currentTarget.style.setProperty('--zy', `${y.toFixed(1)}%`);
  };

  return (
    <div className="ww-pdp-gallery">
      <div
        data-theme="dark"
        data-zoomable={isImage ? 'true' : undefined}
        data-zoomed={isImage && zoomed ? 'true' : undefined}
        className="ww-gallery-main ww-media-frame"
        onMouseEnter={event => {
          if (!isImage) return;
          if (typeof window !== 'undefined' && window.matchMedia?.('(pointer: fine)').matches) {
            updateOrigin(event);
            setZoomed(true);
          }
        }}
        onMouseMove={event => {
          if (isImage && zoomed) updateOrigin(event);
        }}
        onMouseLeave={() => setZoomed(false)}
        onClick={event => {
          if (!isImage) return;
          updateOrigin(event);
          setZoomed(current => !current);
        }}
      >
        {item?.mediaType === 'VIDEO' ? (
          <video key={item.url} src={item.url} controls preload="metadata" aria-label={t('flipVideo')} />
        ) : (
          <>
            <ProgressiveImage
              key={item?.url ?? 'placeholder'}
              className="ww-gallery-img"
              src={item?.url ?? '/assets/placeholders/deck-placeholder.png'}
              cloudinaryWidth={1280}
              alt={`${title} · ${safeIndex + 1}`}
              width={600}
              height={680}
              loading="eager"
              fetchPriority="high"
            />
            <span className="ww-gallery-zoom-hint" aria-hidden="true">
              {t('hoverToZoom')}
            </span>
          </>
        )}
        {media.length > 0 && (
          <button
            type="button"
            className="ww-lightbox-trigger"
            aria-label={t('openLightbox')}
            onClick={e => {
              e.stopPropagation();
              setZoomed(false);
              setLightboxOpen(true);
            }}
          >
            <Expand size={16} aria-hidden="true" />
          </button>
        )}
      </div>
      <div className="ww-thumbnails">
        {media.map((m, index) => (
          <button
            data-theme="dark"
            className="ww-thumbnail"
            key={m.id}
            aria-label={`${m.mediaType === 'VIDEO' ? t('flipVideo') : t('image')} ${index + 1}`}
            aria-pressed={index === safeIndex}
            onClick={() => {
              setSelected(index);
              setZoomed(false);
            }}
          >
            {m.mediaType === 'VIDEO' ? (
              <span>▶</span>
            ) : (
              <ProgressiveImage src={m.url} cloudinaryWidth={160} alt="" width={72} height={88} loading="lazy" />
            )}
          </button>
        ))}
      </div>

      {lightboxOpen && (
        <div
          className="ww-lightbox-backdrop"
          role="dialog"
          aria-modal="true"
          aria-label={title}
          onClick={e => {
            if (e.target === e.currentTarget) setLightboxOpen(false);
          }}
        >
          <div className="ww-lightbox-stage" data-theme="dark">
            <button type="button" className="ww-lightbox-close" aria-label={t('close')} onClick={() => setLightboxOpen(false)}>
              <X size={20} aria-hidden="true" />
            </button>
            {media.length > 1 && (
              <button
                type="button"
                className="ww-lightbox-nav ww-lightbox-prev"
                aria-label={t('prevSlide')}
                onClick={() => setSelected(i => (i - 1 + media.length) % media.length)}
              >
                <ChevronLeft size={22} aria-hidden="true" />
              </button>
            )}
            <div className="ww-lightbox-media">
              {item?.mediaType === 'VIDEO' ? (
                <video key={item.url} src={item.url} controls autoPlay preload="metadata" />
              ) : (
                /* eslint-disable-next-line @next/next/no-img-element */
                <img src={item?.url ?? '/assets/placeholders/deck-placeholder.png'} alt={`${title} · ${safeIndex + 1}`} />
              )}
            </div>
            {media.length > 1 && (
              <button
                type="button"
                className="ww-lightbox-nav ww-lightbox-next"
                aria-label={t('nextSlide')}
                onClick={() => setSelected(i => (i + 1) % media.length)}
              >
                <ChevronRight size={22} aria-hidden="true" />
              </button>
            )}
            <p className="ww-lightbox-counter tabular-nums">
              {safeIndex + 1} / {Math.max(1, media.length)}
            </p>
          </div>
        </div>
      )}
    </div>
  );
}

export function Reviews({ reviews }: { reviews: PublicReview[] }) {
  const { t } = useLocale();
  const [onlyMedia, setOnlyMedia] = useState(false);

  const mediaCount = reviews.filter(r => r.mediaUrls && r.mediaUrls.length > 0).length;
  const visible = onlyMedia ? reviews.filter(r => r.mediaUrls && r.mediaUrls.length > 0) : reviews;
  const avg = reviews.length ? reviews.reduce((sum, r) => sum + r.rating, 0) / reviews.length : 0;
  const dist = [5, 4, 3, 2, 1].map(star => ({
    star,
    count: reviews.filter(r => r.rating === star).length,
  }));

  return (
    <section className="ww-stack ww-reviews ww-panel">
      <div className="ww-section-head">
        <h2>{t('reviews')}</h2>
        {reviews.length > 0 && (
          <div className="ww-review-filters" role="group" aria-label={t('reviewsSummary')}>
            <button
              type="button"
              className="ww-preset-btn"
              aria-pressed={!onlyMedia}
              onClick={() => setOnlyMedia(false)}
            >
              {t('reviewsAll')} ({reviews.length})
            </button>
            <button
              type="button"
              className="ww-preset-btn"
              aria-pressed={onlyMedia}
              onClick={() => setOnlyMedia(true)}
            >
              {t('reviewsWithMedia')} ({mediaCount})
            </button>
          </div>
        )}
      </div>

      {reviews.length > 0 && (
        <div className="ww-review-summary">
          <div className="ww-review-score">
            <strong className="ww-price ww-price-large tabular-nums">{avg.toFixed(1)}/5</strong>
            <span className="ww-review-stars" aria-hidden="true">
              {[1, 2, 3, 4, 5].map(n => (
                <Star key={n} size={15} fill={n <= Math.round(avg) ? 'currentColor' : 'none'} />
              ))}
            </span>
            <span className="ww-muted tabular-nums">
              {reviews.length} {t('reviewsCount')}
            </span>
          </div>
          <div className="ww-review-bars">
            {dist.map(row => {
              const pct = reviews.length ? (row.count / reviews.length) * 100 : 0;
              return (
                <div key={row.star} className="ww-review-bar-row tabular-nums">
                  <span>{row.star}★</span>
                  <div className="ww-review-bar-track">
                    <span className="ww-review-bar-fill" style={{ width: `${pct}%` }} />
                  </div>
                  <span className="ww-muted">{row.count}</span>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {visible.length === 0 && <p className="ww-muted">{t('reviewsEmpty')}</p>}
      {visible.length > 0 && (
        <div className="ww-product-grid">
          {visible.map(review => (
            <article className="ww-review-card" key={review.id}>
              <p className="ww-price tabular-nums">
                {review.rating}/5 · {review.authorName}
              </p>
              <p>{review.comment}</p>
              {review.mediaUrls?.map(url =>
                /\.(mp4|webm)(?:\?|$)/i.test(url) ? (
                  <video key={url} src={url} controls preload="metadata" />
                ) : (
                  <a key={url} href={url} target="_blank" rel="noreferrer">
                    <ProgressiveImage src={url} cloudinaryWidth={640} width={320} height={320} alt={t('reviewMedia')} loading="lazy" />
                  </a>
                ),
              )}
            </article>
          ))}
        </div>
      )}
    </section>
  );
}

function BackInStockForm({ variantId }: { variantId: string }) {
  const { user } = useAccount();
  const { t, locale, errorText } = useLocale();
  const [email, setEmail] = useState(user?.email ?? '');
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState(false);
  const [error, setError] = useState<Error | null>(null);

  useEffect(() => {
    setDone(false);
    setError(null);
  }, [variantId]);

  return (
    <section className="ww-panel ww-stack ww-restock-box" aria-label={t('backInStockTitle')}>
      <h3>{t('backInStockTitle')}</h3>
      <p className="ww-muted">{t('backInStockHint')}</p>
      {done ? (
        <p className="ww-notice" role="status">{t('backInStockDone')}</p>
      ) : (
        <form
          className="ww-actions"
          onSubmit={event => {
            event.preventDefault();
            const trimmed = email.trim().toLowerCase();
            if (!isValidEmail(trimmed)) {
              setError(new Error(t('invalidFields')));
              return;
            }
            setBusy(true);
            setError(null);
            void catalogApi
              .subscribeBackInStock(variantId, { email: trimmed, locale })
              .then(() => {
                setDone(true);
                emitToast({ message: t('backInStockDone'), tone: 'celestial' });
              })
              .catch(err => setError(err as Error))
              .finally(() => setBusy(false));
          }}
        >
          <Input
            label={t('email')}
            type="email"
            value={email}
            onChange={e => setEmail(e.target.value)}
            required
            maxLength={254}
          />
          <Button type="submit" state={busy ? 'loading' : 'default'}>
            {t('backInStockSubmit')}
          </Button>
        </form>
      )}
      {error && <p className="ww-error" role="alert">{errorText(error)}</p>}
    </section>
  );
}

function PdpAccordions({ variant, hasStory }: { variant: CatalogVariant; hasStory: boolean }) {
  const { t } = useLocale();
  const [openKey, setOpenKey] = useState<'specs' | 'eta' | 'auth' | null>(null);
  const toggle = (key: 'specs' | 'eta' | 'auth') => setOpenKey(prev => (prev === key ? null : key));

  const sizeSummary = [variant.cardCount ? `${variant.cardCount}` : null, variant.cardSizeMm].filter(Boolean).join(' · ') || '—';
  const finishSummary = [variant.cardFinish, variant.edgeFinish, variant.boxType].filter(Boolean).join(' · ') || '—';
  const etaSummary =
    variant.stockMode === 'IN_STOCK'
      ? t('pdpAccEtaInStock')
      : variant.etaText
        ? t('pdpAccEtaOrder').replace('{eta}', variant.etaText)
        : t('pdpAccEtaOrderFallback');

  return (
    <div className="ww-accordions" role="region" aria-label={t('specs')}>
      <div className="ww-accordion-item">
        <button
          type="button"
          className="ww-accordion-trigger"
          aria-expanded={openKey === 'specs'}
          aria-controls="pdp-acc-specs"
          onClick={() => toggle('specs')}
        >
          <span>{t('pdpAccSpecsTitle')}</span>
          {openKey === 'specs' ? <Minus size={15} aria-hidden="true" /> : <Plus size={15} aria-hidden="true" />}
        </button>
        {openKey === 'specs' && (
          <div id="pdp-acc-specs" className="ww-accordion-panel">
            <dl className="ww-accordion-specs">
              <div>
                <dt>{t('cardCount')} / {t('cardSize')}</dt>
                <dd className="tabular-nums">{sizeSummary}</dd>
              </div>
              <div>
                <dt>{t('paper')}</dt>
                <dd>{variant.paperGsm || '—'}</dd>
              </div>
              <div>
                <dt>{t('finish')}</dt>
                <dd>{finishSummary}</dd>
              </div>
            </dl>
            <div className="ww-accordion-links">
              <a className="ww-text-link" href="#pdp-compare">
                {t('pdpAccSpecsCompareLink')} ↓
              </a>
              {hasStory && (
                <a className="ww-text-link" href="#pdp-story">
                  {t('pdpAccSpecsStoryLink')} ↓
                </a>
              )}
            </div>
          </div>
        )}
      </div>

      <div className="ww-accordion-item">
        <button
          type="button"
          className="ww-accordion-trigger"
          aria-expanded={openKey === 'eta'}
          aria-controls="pdp-acc-eta"
          onClick={() => toggle('eta')}
        >
          <span>{t('pdpAccEtaTitle')}</span>
          {openKey === 'eta' ? <Minus size={15} aria-hidden="true" /> : <Plus size={15} aria-hidden="true" />}
        </button>
        {openKey === 'eta' && (
          <div id="pdp-acc-eta" className="ww-accordion-panel">
            <p>{etaSummary}</p>
            <p className="ww-muted">{t('pdpAccEtaMixedRule')}</p>
          </div>
        )}
      </div>

      <div className="ww-accordion-item">
        <button
          type="button"
          className="ww-accordion-trigger"
          aria-expanded={openKey === 'auth'}
          aria-controls="pdp-acc-auth"
          onClick={() => toggle('auth')}
        >
          <span>{t('pdpAccAuthTitle')}</span>
          {openKey === 'auth' ? <Minus size={15} aria-hidden="true" /> : <Plus size={15} aria-hidden="true" />}
        </button>
        {openKey === 'auth' && (
          <div id="pdp-acc-auth" className="ww-accordion-panel">
            <p>{t('pdpAccAuthBody')}</p>
            <Link className="ww-text-link" href="/chinh-sach/return-policy">
              {t('pdpAccPolicyLink')} ↗
            </Link>
          </div>
        )}
      </div>
    </div>
  );
}

export function ProductPage({ slug, initialProduct }: { slug: string; initialProduct?: ProductDetail }) {
  const { locale, t, label, errorText } = useLocale();
  const params = useSearchParams();
  const router = useRouter();
  const pathname = usePathname();
  const cart = useCart();
  const wishlist = useWishlist();
  const form = useAuthForm();
  const { user } = useAccount();
  const [stockRevision, setStockRevision] = useState(0);
  const [recent, setRecent] = useState<RecentlyViewedItem[]>([]);
  const [stickyVisible, setStickyVisible] = useState(false);
  const ctaRef = useRef<HTMLDivElement>(null);

  const resource = useResource(() => catalogApi.product(slug, locale).then(r => r.data), `product:${slug}:${locale}:${stockRevision}`, true, { initialData: initialProduct });
  const product = resource.data;
  const selected = product?.variants.find(v => v.id === params.get('variant') || v.slug === params.get('variant')) ?? product?.variants[0];
  const media = useMemo(() => product?.media.filter(m => !m.variantId || m.variantId === selected?.id) ?? [], [product, selected?.id]);
  const visibleRecent = useMemo(() => {
    const relatedIds = new Set((product?.relatedProducts ?? []).map(item => item.id));
    return recent.filter(item => !relatedIds.has(item.id));
  }, [recent, product?.relatedProducts]);

  useEffect(() => {
    if (!product) return;
    recordRecentlyViewed(product);
    setRecent(readRecentlyViewed(product.id));
  }, [product]);

  useEffect(() => {
    const node = ctaRef.current;
    if (!node || typeof IntersectionObserver === 'undefined') {
      setStickyVisible(false);
      return;
    }
    const observer = new IntersectionObserver(
      entries => {
        const entry = entries[0];
        if (!entry) return;
        setStickyVisible(!entry.isIntersecting && entry.boundingClientRect.top < 0);
      },
      { threshold: 0 },
    );
    observer.observe(node);
    return () => observer.disconnect();
  }, [product?.id, selected?.id]);

  const productJsonLd = product && selected ? {
    '@context': 'https://schema.org',
    '@type': 'Product',
    name: product.title,
    description: product.shortSummary ?? undefined,
    sku: selected.sku,
    image: media.filter(m => m.mediaType === 'IMAGE').map(m => m.url),
    brand: product.publisher ? { '@type': 'Brand', name: product.publisher } : undefined,
    offers: {
      '@type': 'Offer',
      priceCurrency: 'VND',
      price: selected.effectivePrice,
      availability:
        selected.stockMode === 'IN_STOCK'
          ? 'https://schema.org/InStock'
          : selected.stockMode === 'PRE_ORDER'
            ? 'https://schema.org/PreOrder'
            : selected.stockMode === 'ORDER'
              ? 'https://schema.org/BackOrder'
              : 'https://schema.org/OutOfStock',
    },
    ...(product.ratingCount > 0
      ? {
          aggregateRating: {
            '@type': 'AggregateRating',
            ratingValue: Number(product.ratingAvg),
            reviewCount: product.ratingCount,
          },
        }
      : {}),
  } : null;

  const breadcrumbJsonLd = product ? {
    '@context': 'https://schema.org',
    '@type': 'BreadcrumbList',
    itemListElement: [
      { '@type': 'ListItem', position: 1, name: t('home'), item: '/' },
      { '@type': 'ListItem', position: 2, name: t('productsNav'), item: '/san-pham' },
      { '@type': 'ListItem', position: 3, name: product.title, item: `/san-pham/${product.slug}` },
    ],
  } : null;

  const isSaved = product ? wishlist.isSaved(product.id) : false;
  const [heartPop, setHeartPop] = useState(false);
  const popTimerRef = useRef<number | null>(null);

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

  const handleBuyNow = () => {
    if (!selected) return;
    void form.run(async () => {
      await cart.add({ variantId: selected.id, quantity: 1, previousUnitPrice: selected.effectivePrice });
      router.push('/thanh-toan');
    });
  };

  const handleAddToCart = () => {
    if (!selected) return;
    void form.run(async () => {
      await cart.add({ variantId: selected.id, quantity: 1, previousUnitPrice: selected.effectivePrice });
      form.setSuccess(t('addedToCart'));
      window.dispatchEvent(new Event('ww:open-cart-drawer'));
    });
  };

  return (
    <main className="ww-store-page ww-stack ww-pdp-page">
      {productJsonLd && <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(productJsonLd) }} />}
      {breadcrumbJsonLd && <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(breadcrumbJsonLd) }} />}
      <Link className="ww-text-link" href="/san-pham">
        ← {t('productsNav')}
      </Link>
      <StoreStates error={resource.error} retry={resource.retry} />
      <BoneSkeleton name="store-pdp-detail" loading={resource.loading} fixture={<PdpFixture />}>
        {product && selected && (
          <>
            <div className="ww-pdp-sheet ww-panel">
              <div className="ww-pdp-hero">
                <MediaGallery media={media} title={product.title} />
                <section className="ww-stack">
                <p className="ww-eyebrow">
                  {label(product.tarotSystem)} · {label(product.originCountry)}
                </p>
                <div className="ww-pdp-title-row">
                  <h1>{product.title}</h1>
                  <button
                    type="button"
                    className="ww-wishlist-btn ww-wishlist-btn--lg"
                    aria-label={isSaved ? t('wishlistSaved') : t('wishlistAdd')}
                    aria-pressed={isSaved}
                    data-pop={heartPop ? 'true' : undefined}
                    disabled={wishlist.busyId === product.id}
                    onClick={() => {
                      if (!isSaved) triggerHeartPop();
                      void wishlist.toggle(product.id);
                    }}
                  >
                    <Heart size={18} fill={isSaved ? 'currentColor' : 'none'} aria-hidden="true" />
                  </button>
                </div>
                <p className="ww-muted">
                  {product.titleEn} · {[product.author, product.publisher, product.illustrator].filter(Boolean).join(' · ')}
                </p>
                <StockLabel mode={selected.stockMode} eta={selected.etaText} />
                {selected.isLimited && <p className="ww-price">{t('erp222')}</p>}
                <div className="ww-price-row">
                  <span key={selected.id} className="ww-price ww-price-large ww-price-pulse tabular-nums">
                    {formatMoney(selected.effectivePrice, locale)}
                    {selected.isOnSale && <del>{formatMoney(selected.price, locale)}</del>}
                  </span>
                  <span className="ww-vip">
                    +{Math.floor(selected.effectivePrice / 1000)} {t('estimatedPoints')}
                  </span>
                </div>
                <p className="ww-muted">{t('pointsEstimateHint')}</p>
                {selected.isOnSale && selected.saleEndAt && (
                  <p>
                    {t('saleEnds')} <CountdownTimer until={selected.saleEndAt} onExpire={() => setStockRevision(n => n + 1)} />
                  </p>
                )}
                <div className="ww-actions" role="group" aria-label={t('variant')}>
                  {product.variants.map(v => (
                    <Button
                      key={v.id}
                      variant="secondary"
                      aria-pressed={v.id === selected.id}
                      onClick={() => {
                        const q = new URLSearchParams(params);
                        q.set('variant', v.slug);
                        router.replace(`${pathname}?${q}`, { scroll: false });
                      }}
                    >
                      {locale === 'en' ? v.nameEn || v.nameVi : v.nameVi}
                    </Button>
                  ))}
                </div>
                <p>{product.shortSummary}</p>
                <div ref={ctaRef} className="ww-actions">
                  <Button
                    disabled={!cart.ready || cart.busy || selected.stockMode === 'OUT_OF_STOCK'}
                    state={form.busy ? 'loading' : 'default'}
                    onClick={handleBuyNow}
                  >
                    {t('buyNow')}
                  </Button>
                  <Button
                    variant="secondary"
                    disabled={!cart.ready || cart.busy || selected.stockMode === 'OUT_OF_STOCK'}
                    onClick={handleAddToCart}
                  >
                    {t('addToCart')}
                  </Button>
                  <Button
                    variant="secondary"
                    onClick={() =>
                      window.dispatchEvent(
                        new CustomEvent('ww:open-chat', {
                          detail: { productId: product.id, productTitle: product.title, productSlug: product.slug },
                        }),
                      )
                    }
                  >
                    {t('askProduct')} ↗
                  </Button>
                </div>
                {selected.stockMode === 'OUT_OF_STOCK' && <BackInStockForm variantId={selected.id} />}
                {!user && selected.stockMode !== 'IN_STOCK' && selected.stockMode !== 'OUT_OF_STOCK' && (
                  <Link href="/dang-nhap?next=/thanh-toan" className="ww-text-link">
                    {t('orderLogin')}
                  </Link>
                )}
                {form.error && (
                  <p role="alert" className="ww-error">
                    {errorText(form.error)}
                  </p>
                )}
                {cart.error && <StoreStates error={cart.error} retry={cart.refresh} />}
                {form.success && <p role="status">{form.success}</p>}
                <PdpAccordions variant={selected} hasStory={Boolean(product.storyMarkdown || product.freeGuidebookUrl)} />
                </section>
              </div>

              <DeckCompareTable id="pdp-compare" variants={product.variants} selected={selected.id} />

              <section id="pdp-story" className="ww-story-panel">
                <div className="ww-story-aside">
                  <h2>{t('story')}</h2>
                  <dl className="ww-story-colophon">
                    {product.author && (
                      <div>
                        <dt>{t('author')}</dt>
                        <dd>{product.author}</dd>
                      </div>
                    )}
                    {product.illustrator && (
                      <div>
                        <dt>{t('illustrator')}</dt>
                        <dd>{product.illustrator}</dd>
                      </div>
                    )}
                    {product.publisher && (
                      <div>
                        <dt>{t('publisher')}</dt>
                        <dd>{product.publisher}</dd>
                      </div>
                    )}
                    <div>
                      <dt>{t('system')}</dt>
                      <dd>{label(product.tarotSystem)}</dd>
                    </div>
                    <div>
                      <dt>{t('originCountry')}</dt>
                      <dd>{label(product.originCountry)}</dd>
                    </div>
                  </dl>
                  {product.freeGuidebookUrl && (
                    <a className="ww-text-link" href={product.freeGuidebookUrl} target="_blank" rel="noreferrer">
                      {t('freeGuidebook')} ↗
                    </a>
                  )}
                </div>
                <div className="ww-story-body ww-policy-body">
                  {product.storyMarkdown ? renderPolicyMarkdown(product.storyMarkdown) : <p className="ww-muted">{product.shortSummary}</p>}
                </div>
              </section>

              <Reviews reviews={product.reviews} />
            </div>

            {product.relatedCombos && product.relatedCombos.length > 0 && (
              <section className="ww-stack ww-pdp-discovery">
                <div className="ww-section-head">
                  <h2>{t('relatedCombos')}</h2>
                  <Link className="ww-text-link" href="/combo">
                    {t('viewAll')} ↗
                  </Link>
                </div>
                <div className="ww-product-grid">
                  {product.relatedCombos.map(combo => {
                    const comboTitle = locale === 'en' ? combo.titleEn || combo.titleVi : combo.titleVi;
                    return (
                      <article className="ww-deck" key={combo.id}>
                        <Link data-theme="dark" className="ww-deck-media" href={`/combo/${combo.slug}`}>
                          <ProgressiveImage
                            src={combo.coverUrl || '/assets/placeholders/deck-placeholder.png'}
                            cloudinaryWidth={640}
                            alt={comboTitle}
                            width={480}
                            height={560}
                            loading="lazy"
                          />
                          <StockLabel mode={combo.effectiveStockMode} />
                        </Link>
                        <div className="ww-deck-body">
                          <h3>
                            <Link href={`/combo/${combo.slug}`}>{comboTitle}</Link>
                          </h3>
                          <div className="ww-price-row">
                            <span className="ww-price tabular-nums">{formatMoney(combo.comboPrice, locale)}</span>
                            <Link className="ww-text-link" href={`/combo/${combo.slug}`}>
                              {t('details')} ↗
                            </Link>
                          </div>
                        </div>
                      </article>
                    );
                  })}
                </div>
              </section>
            )}

            {product.relatedProducts && product.relatedProducts.length > 0 && (
              <section className="ww-stack ww-pdp-discovery">
                <div className="ww-section-head">
                  <h2>{t('relatedDecks')}</h2>
                  <Link className="ww-text-link" href="/san-pham">
                    {t('viewAll')} ↗
                  </Link>
                </div>
                <div className="ww-product-grid">
                  {product.relatedProducts.map(item => (
                    <DeckCard key={item.id} product={item} />
                  ))}
                </div>
              </section>
            )}

            {visibleRecent.length > 0 && (
              <section className="ww-stack ww-pdp-discovery">
                <div className="ww-section-head">
                  <h2>{t('recentlyViewed')}</h2>
                </div>
                <div className="ww-product-grid">
                  {visibleRecent.map(item => (
                    <article className="ww-deck" key={item.id}>
                      <Link data-theme="dark" className="ww-deck-media" href={`/san-pham/${item.slug}`}>
                        <ProgressiveImage src={item.coverUrl} cloudinaryWidth={480} alt={item.title} width={480} height={560} loading="lazy" />
                        <StockLabel mode={item.stockMode} eta={item.etaText} />
                      </Link>
                      <div className="ww-deck-body">
                        <h3>
                          <Link href={`/san-pham/${item.slug}`}>{item.title}</Link>
                        </h3>
                        <div className="ww-price-row">
                          <span className="ww-price tabular-nums">
                            {formatMoney(item.effectivePrice, locale)}
                            {item.isOnSale && <del>{formatMoney(item.price, locale)}</del>}
                          </span>
                          <Link className="ww-text-link" href={`/san-pham/${item.slug}`}>
                            {t('details')} ↗
                          </Link>
                        </div>
                      </div>
                    </article>
                  ))}
                </div>
              </section>
            )}

            {stickyVisible && (
              <div className="ww-pdp-sticky-bar" role="region" aria-label={product.title}>
                <div className="ww-pdp-sticky-inner">
                  <div className="ww-pdp-sticky-info">
                    <span className="ww-pdp-sticky-thumb" data-theme="dark" aria-hidden="true">
                      <ProgressiveImage
                        src={resolveCoverMedia(media)}
                        cloudinaryWidth={100}
                        width={36}
                        height={46}
                        alt=""
                        loading="lazy"
                      />
                    </span>
                    <div className="ww-pdp-sticky-meta">
                      <strong>{product.title}</strong>
                      <span className="ww-muted">
                        {locale === 'en' ? selected.nameEn || selected.nameVi : selected.nameVi} ·{' '}
                        <span className="ww-price tabular-nums">{formatMoney(selected.effectivePrice, locale)}</span>
                      </span>
                    </div>
                  </div>
                  <div className="ww-pdp-sticky-actions">
                    <Button
                      variant="secondary"
                      disabled={!cart.ready || cart.busy || selected.stockMode === 'OUT_OF_STOCK'}
                      onClick={handleAddToCart}
                    >
                      {t('addToCart')}
                    </Button>
                    <Button
                      disabled={!cart.ready || cart.busy || selected.stockMode === 'OUT_OF_STOCK'}
                      state={form.busy ? 'loading' : 'default'}
                      onClick={handleBuyNow}
                    >
                      {t('buyNow')}
                    </Button>
                  </div>
                </div>
              </div>
            )}
          </>
        )}
      </BoneSkeleton>
    </main>
  );
}

export function ComboPage({ slug }: { slug?: string }) {
  const { t, locale, errorText } = useLocale();
  const params = useSearchParams();
  const router = useRouter();
  const page = Number(params.get('page')) || 1;
  const cart = useCart();
  const form = useAuthForm();
  const list = useResource(() => catalogApi.combos({ page, limit: 12 }), `combos:${page}`, !slug);
  const detail = useResource(() => catalogApi.combo(slug!).then(r => r.data), `combo:${slug}`, !!slug);
  const combos = slug ? (detail.data ? [detail.data] : []) : (list.data?.data ?? []);
  const total = list.data?.meta?.total ?? combos.length;
  const heading = `${t('productsNav')} / ${t('erp111')}`;

  if (slug) {
    return (
      <main className="ww-store-page ww-stack">
        <Link className="ww-text-link" href="/combo">
          ← {heading}
        </Link>
        <StoreStates loading={detail.loading} error={detail.error} retry={detail.retry} empty={!combos.length && !detail.loading} />
        {combos.map(combo => {
          const comboTitle = locale === 'en' ? combo.titleEn || combo.titleVi : combo.titleVi;
          return (
            <article className="ww-pdp-layout" key={combo.id}>
              <div data-theme="dark" className="ww-deck-media">
                <ProgressiveImage
                  src={combo.coverUrl || '/assets/placeholders/deck-placeholder.png'}
                  cloudinaryWidth={960}
                  alt={comboTitle}
                  width={480}
                  height={560}
                  loading="eager"
                  fetchPriority="high"
                />
                <StockLabel mode={combo.effectiveStockMode} />
              </div>
              <div className="ww-deck-body ww-stack">
                <h1>{comboTitle}</h1>
                {combo.description && <p>{combo.description}</p>}
                <p className="ww-price ww-price-large tabular-nums">{formatMoney(combo.comboPrice, locale)}</p>
                <ul>
                  {combo.items.map(item => (
                    <li key={item.id}>
                      {item.quantity} ×{' '}
                      <Link className="ww-text-link" href={`/san-pham/${item.variant.product.slug}?variant=${item.variant.slug}`}>
                        {item.variant.product.titleVi} · {item.variant.nameVi}
                      </Link>
                      {item.variant.etaText && <span> · {item.variant.etaText}</span>}
                    </li>
                  ))}
                </ul>
                <p>{combo.showBuySeparately ? t('comboSeparate') : t('comboTogether')}</p>
                <div className="ww-actions">
                  <Button
                    disabled={!cart.ready || cart.busy || combo.effectiveStockMode === 'OUT_OF_STOCK'}
                    state={form.busy ? 'loading' : 'default'}
                    onClick={() => {
                      void form.run(async () => {
                        await cart.add({ comboId: combo.id, quantity: 1, previousUnitPrice: combo.comboPrice });
                        form.setSuccess(t('addedToCart'));
                        window.dispatchEvent(new Event('ww:open-cart-drawer'));
                      });
                    }}
                  >
                    {t('addToCart')}
                  </Button>
                </div>
              </div>
            </article>
          );
        })}
        {form.error && (
          <p role="alert" className="ww-error">
            {errorText(form.error)}
          </p>
        )}
        {form.success && <p role="status">{form.success}</p>}
      </main>
    );
  }

  return (
    <main className="ww-store-page ww-stack">
      <header className="ww-section-head">
        <div>
          <h1>{heading}</h1>
        </div>
        <p className="tabular-nums">
          {total} {t('combosCount')}
        </p>
      </header>
      <StoreStates error={list.error} retry={list.retry} empty={!combos.length && !list.loading} />
      <BoneSkeleton name="store-combo-grid" loading={list.loading} fixture={<DeckGridFixture count={3} />}>
        <div className="ww-product-grid">
          {combos.map(combo => {
            const comboTitle = locale === 'en' ? combo.titleEn || combo.titleVi : combo.titleVi;
            return (
              <article className="ww-deck" key={combo.id}>
                <Link
                  data-theme="dark"
                  className="ww-deck-media"
                  href={`/combo/${combo.slug}`}
                  aria-label={comboTitle}
                >
                  <ProgressiveImage
                    src={combo.coverUrl || '/assets/placeholders/deck-placeholder.png'}
                    cloudinaryWidth={640}
                    alt={comboTitle}
                    width={480}
                    height={560}
                    loading="lazy"
                  />
                  <StockLabel mode={combo.effectiveStockMode} />
                </Link>
                <div className="ww-deck-body">
                  <h3>
                    <Link href={`/combo/${combo.slug}`}>{comboTitle}</Link>
                  </h3>
                  {combo.description && <p className="ww-muted ww-deck-clamp">{combo.description}</p>}
                  <div className="ww-price-row">
                    <span className="ww-price tabular-nums">{formatMoney(combo.comboPrice, locale)}</span>
                    <Link className="ww-text-link" href={`/combo/${combo.slug}`}>
                      {t('details')} ↗
                    </Link>
                  </div>
                </div>
              </article>
            );
          })}
        </div>
      </BoneSkeleton>
      {total > 12 && (
        <div className="ww-pagination">
          <Button variant="secondary" disabled={page <= 1} onClick={() => router.push(`/combo${queryString({ page: page - 1 })}`)}>
            {t('previous')}
          </Button>
          <span>
            {page} / {Math.ceil(total / 12)}
          </span>
          <Button variant="secondary" disabled={page * 12 >= total} onClick={() => router.push(`/combo?page=${page + 1}`)}>
            {t('next')}
          </Button>
        </div>
      )}
    </main>
  );
}
