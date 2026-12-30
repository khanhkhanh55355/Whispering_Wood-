'use client';
import { useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { ChevronLeft, ChevronRight, Moon, Star, Sun, ShieldCheck, Clock, Package, Award } from 'lucide-react';
import { useLocale } from '@/features/account/AppProviders';
import { useStoreConfig } from './useStoreConfig';
import { useResource } from './useResource';
import { catalogApi } from '@/lib/api/catalog.api';
import { optimizeCloudinaryUrl } from '@/lib/media';
import { DeckCard } from '@/components/store/DeckCard';
import { StoreStates } from '@/components/store/StoreStates';
import { Reviews } from './CatalogPages';
import { ScrollReveal } from '@/components/ui/ScrollReveal';
import { BoneSkeleton } from '@/components/ui/BoneSkeleton';
import { DeckGridFixture } from '@/components/ui/SkeletonFixtures';
import { ProgressiveImage } from '@/components/ui/ProgressiveImage';
import { StudioCertificatesSection } from '@/components/store/StudioCertificatesSection';
import { activeHeroBanners, isNewsHeroBanner, resolveBannerText, safeHeroHref } from './heroBanner';
import { selectForestPicks } from './luxuryHelpers';
import type { Product, StoreConfig, StudioCertificate } from '@/types/catalog.types';

const HERO_INTERVAL_MS = 6000;
const DEFAULT_HERO_BANNER_IMAGE = '/assets/banners/hero-default.webp';
const DEFAULT_HERO_BANNER_MOBILE_IMAGE = '/assets/banners/hero-default-mobile.webp';
const DEFAULT_PORTAL_IMAGES: Partial<Record<'TAROT' | 'ORACLE' | 'LENORMAND' | 'OTHER', string>> = {
  TAROT: '/assets/categories/tarot-portal-top.webp',
  OTHER: '/assets/categories/other-portal-top.webp',
};
const DEFAULT_PORTAL_MOBILE_IMAGES: Partial<Record<'TAROT' | 'ORACLE' | 'LENORMAND' | 'OTHER', string>> = {
  TAROT: '/assets/categories/tarot-portal-top-mobile.webp',
  OTHER: '/assets/categories/other-portal-top-mobile.webp',
};

export interface HomePageProps {
  initialConfig?: StoreConfig;
  initialProducts?: Product[];
  initialCollector?: Product[];
  initialCertificates?: StudioCertificate[];
}

export function HomePage({
  initialConfig,
  initialProducts,
  initialCollector,
  initialCertificates,
}: HomePageProps = {}) {
  const { locale, t } = useLocale();
  const { config } = useStoreConfig(initialConfig);
  const reviewsAnchorRef = useRef<HTMLDivElement>(null);
  const [reviewsInView, setReviewsInView] = useState(false);

  useEffect(() => {
    const node = reviewsAnchorRef.current;
    if (!node || typeof IntersectionObserver === 'undefined') {
      setReviewsInView(true);
      return;
    }
    const observer = new IntersectionObserver(
      entries => {
        if (entries.some(entry => entry.isIntersecting)) {
          setReviewsInView(true);
          observer.disconnect();
        }
      },
      { rootMargin: '320px 0px' },
    );
    observer.observe(node);
    return () => observer.disconnect();
  }, []);

  const products = useResource(
    async () => {
      const [preOrderRes, newestRes] = await Promise.all([
        catalogApi.products({ locale, stockMode: 'PRE_ORDER', sort: 'newest', limit: 4 }).catch(() => ({ data: [] as Product[] })),
        catalogApi.products({ locale, sort: 'newest', limit: 8 }),
      ]);
      return selectForestPicks(preOrderRes.data, newestRes.data, 4);
    },
    `home:${locale}`,
    true,
    { initialData: locale === 'vi' ? initialProducts : undefined },
  );
  const collector = useResource(
    () => catalogApi.products({ locale, collectorHighlight: true, sort: 'collector_order', limit: 4 }).then(r => r.data),
    `home-collector:${locale}`,
    true,
    { initialData: locale === 'vi' ? initialCollector : undefined },
  );
  const certificates = useResource(
    () =>
      catalogApi
        .certificates(undefined, { quiet: true })
        .then(r => r.data)
        .catch(() => [] as StudioCertificate[]),
    'home-certificates',
    true,
    { initialData: initialCertificates },
  );
  const hasCertificates = Boolean(
    Array.isArray(certificates.data) && certificates.data.some(cert => cert.isActive),
  );
  const forestProducts = products.data?.filter(product => !collector.data?.some(item => item.id === product.id));
  const reviews = useResource(
    async () => {
      const bestsellers = await catalogApi
        .products({ locale, sort: 'bestselling', limit: 4 })
        .then(r => r.data)
        .catch(() => [] as Product[]);
      const candidates = bestsellers.length ? bestsellers : (products.data ?? []);
      const details = await Promise.all(
        candidates.map(p => catalogApi.product(p.slug, locale).catch(() => null)),
      );
      return details
        .flatMap(r => r?.data.reviews ?? [])
        .filter(r => r.mediaUrls?.length)
        .slice(0, 3);
    },
    `home-reviews:${locale}:${products.data?.map(p => p.id).join(',') ?? ''}`,
    reviewsInView,
  );

  const slides = activeHeroBanners(config?.banners);
  const [slideIndex, setSlideIndex] = useState(0);
  const [paused, setPaused] = useState(false);

  const safeIndex = slides.length ? slideIndex % slides.length : 0;
  const activeSlide = slides.length ? slides[safeIndex] : null;

  useEffect(() => {
    if (slides.length < 2 || paused) return;
    if (typeof window !== 'undefined' && window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) return;
    const timer = window.setInterval(() => {
      setSlideIndex(prev => (prev + 1) % slides.length);
    }, HERO_INTERVAL_MS);
    return () => window.clearInterval(timer);
  }, [slides.length, paused]);

  const slideCopy = activeSlide ? resolveBannerText(activeSlide, locale) : null;
  const slideLink = activeSlide ? safeHeroHref(activeSlide.linkUrl) : null;
  const categories = [
    ['TAROT', 'tarot', Sun],
    ['ORACLE', 'oracle', Moon],
    ['LENORMAND', 'lenormand', Star],
    ['OTHER', 'khac', Package],
  ] as const;

  const isFirstSlide = safeIndex === 0;
  const slideVisual = activeSlide && slideCopy && activeSlide.imageUrl ? (
    <picture className="ww-hero-picture">
      {activeSlide.mobileUrl && (
        <source media="(max-width: 767px)" srcSet={optimizeCloudinaryUrl(activeSlide.mobileUrl, 768)} />
      )}
      <ProgressiveImage
        className="ww-hero-image"
        src={activeSlide.imageUrl}
        cloudinaryWidth={1280}
        alt={slideCopy.title}
        loading={isFirstSlide ? 'eager' : 'lazy'}
        fetchPriority={isFirstSlide ? 'high' : 'auto'}
      />
    </picture>
  ) : (
    <picture className="ww-hero-picture">
      <source media="(max-width: 767px)" srcSet={DEFAULT_HERO_BANNER_MOBILE_IMAGE} />
      <ProgressiveImage
        className="ww-hero-image"
        src={DEFAULT_HERO_BANNER_IMAGE}
        alt={slideCopy ? slideCopy.title : t('heroTitle')}
        loading="eager"
        fetchPriority="high"
      />
    </picture>
  );

  const slideKey = activeSlide ? `${activeSlide.id}:${safeIndex}` : 'default';

  const handlePortalMove = (event: React.MouseEvent<HTMLAnchorElement>) => {
    if (typeof window !== 'undefined' && window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) return;
    const rect = event.currentTarget.getBoundingClientRect();
    const nx = ((event.clientX - rect.left) / Math.max(1, rect.width) - 0.5) * 2;
    const ny = ((event.clientY - rect.top) / Math.max(1, rect.height) - 0.5) * 2;
    event.currentTarget.style.setProperty('--px', `${(-nx * 5).toFixed(2)}px`);
    event.currentTarget.style.setProperty('--py', `${(-ny * 5).toFixed(2)}px`);
  };

  const handlePortalLeave = (event: React.MouseEvent<HTMLAnchorElement>) => {
    event.currentTarget.style.setProperty('--px', '0px');
    event.currentTarget.style.setProperty('--py', '0px');
  };

  return (
    <main className="ww-store-page ww-stack ww-home">
      <section
        className="ww-hero ww-panel"
        data-paused={paused ? 'true' : 'false'}
        aria-roledescription={slides.length > 1 ? 'carousel' : undefined}
        aria-label={slides.length > 0 ? t('heroCarouselLabel') : undefined}
        onMouseEnter={() => setPaused(true)}
        onMouseLeave={() => setPaused(false)}
        onFocusCapture={() => setPaused(true)}
        onBlurCapture={e => {
          if (!e.currentTarget.contains(e.relatedTarget as Node | null)) setPaused(false);
        }}
      >
        <div className="ww-hero-grid">
          <div className="ww-hero-copy">
            <div key={slideKey} className="ww-hero-copy-stage">
              <h1>{slideCopy ? slideCopy.title : t('heroTitle')}</h1>
              <div className="ww-indent">
                <p className="ww-muted ww-hero-desc">
                  {slideCopy ? (slideCopy.description ?? '') : t('heroIntro')}
                </p>
                <div className="ww-actions">
                  {activeSlide && slideLink ? (
                    <>
                      {slideLink.external ? (
                        <a className="ww-button" href={slideLink.href} target="_blank" rel="noopener noreferrer">
                          {isNewsHeroBanner(activeSlide) ? t('newsReadMore') : t('newsExploreNow')} ↗
                        </a>
                      ) : (
                        <Link className="ww-button" href={slideLink.href}>
                          {isNewsHeroBanner(activeSlide) ? t('newsReadMore') : t('newsExploreNow')} ↗
                        </Link>
                      )}
                      <Link className="ww-button" data-variant="secondary" href="/san-pham">{t('exploreDecks')}</Link>
                    </>
                  ) : (
                    <>
                      <Link className="ww-button" href="/san-pham">{t('exploreDecks')} ↗</Link>
                      <Link className="ww-button" data-variant="secondary" href="/tra-cuu-don">{t('lookup')}</Link>
                    </>
                  )}
                </div>
              </div>
            </div>
          </div>

          <div data-theme="dark" className="ww-hero-stage ww-media-frame">
            <div key={slideKey} className="ww-hero-media-stage">
              {activeSlide && slideLink ? (
                slideLink.external ? (
                  <a className="ww-hero-media-link" href={slideLink.href} target="_blank" rel="noreferrer">
                    {slideVisual}
                  </a>
                ) : (
                  <Link className="ww-hero-media-link" href={slideLink.href}>
                    {slideVisual}
                  </Link>
                )
              ) : (
                slideVisual
              )}
            </div>
            {slides.length > 1 && (
              <div className="ww-hero-progress-track" aria-hidden="true">
                <span
                  key={slideKey}
                  className="ww-hero-progress-bar"
                  style={{ '--hero-duration': `${HERO_INTERVAL_MS}ms` } as React.CSSProperties}
                />
              </div>
            )}
          </div>
        </div>

        {slides.length > 1 && (
          <div className="ww-hero-controls">
            <div className="ww-hero-dots">
              {slides.map((slide, idx) => (
                <button
                  key={slide.id}
                  type="button"
                  className="ww-hero-dot"
                  aria-label={`${t('slideNumber')} ${idx + 1}`}
                  aria-pressed={idx === safeIndex}
                  onClick={() => setSlideIndex(idx)}
                >
                  {String(idx + 1).padStart(2, '0')}
                </button>
              ))}
            </div>
            <div className="ww-hero-nav-group">
              <button
                type="button"
                className="ww-hero-nav"
                aria-label={t('prevSlide')}
                onClick={() => setSlideIndex(prev => (prev - 1 + slides.length) % slides.length)}
              >
                <ChevronLeft size={18} strokeWidth={1.5} aria-hidden="true" />
              </button>
              <button
                type="button"
                className="ww-hero-nav"
                aria-label={t('nextSlide')}
                onClick={() => setSlideIndex(prev => (prev + 1) % slides.length)}
              >
                <ChevronRight size={18} strokeWidth={1.5} aria-hidden="true" />
              </button>
            </div>
          </div>
        )}
      </section>

      <section>
        <ScrollReveal>
          <div className="ww-section-head">
            <div><h2>{t('categoryExplore')}</h2></div>
            <Link className="ww-text-link" href="/san-pham">{t('viewAll')} ↗</Link>
          </div>
        </ScrollReveal>
        <div className="ww-portals">
          {categories.map(([code, slug, Icon], index) => {
            const category = config?.categories.find(c => c.code === code);
            const defaultImage = DEFAULT_PORTAL_IMAGES[code] ?? null;
            const defaultMobileImage = !category?.imageUrl ? (DEFAULT_PORTAL_MOBILE_IMAGES[code] ?? null) : null;
            const portalImageUrl = category?.imageUrl || defaultImage;
            const hasImage = !!portalImageUrl;
            const defaultFocalClass = !category?.imageUrl && defaultImage ? ` ww-portal-photo--default-${code.toLowerCase()}` : '';
            return (
              <ScrollReveal key={code} delayMs={index * 65}>
                <Link
                  data-theme="dark"
                  data-has-image={hasImage ? 'true' : 'false'}
                  className="ww-portal ww-media-frame"
                  href={`/san-pham?category=${slug}`}
                  onMouseMove={handlePortalMove}
                  onMouseLeave={handlePortalLeave}
                >
                  {hasImage ? (
                    <>
                      <picture className="contents">
                        {defaultMobileImage && (
                          <source media="(max-width: 767px)" srcSet={defaultMobileImage} />
                        )}
                        <ProgressiveImage
                          className={`ww-portal-photo${defaultFocalClass}`}
                          src={portalImageUrl!}
                          cloudinaryWidth={720}
                          alt={t(code)}
                          loading="lazy"
                        />
                      </picture>
                      <span className="ww-portal-scrim" aria-hidden="true">
                        <ProgressiveImage
                          className={`ww-portal-blur-img${defaultFocalClass}`}
                          src={defaultMobileImage ?? portalImageUrl!}
                          cloudinaryWidth={480}
                          alt=""
                          loading="lazy"
                        />
                      </span>
                    </>
                  ) : (
                    <>
                      <Icon className="ww-portal-art" size={84} strokeWidth={0.75} aria-hidden="true" />
                      <span className="ww-portal-lower-tint" aria-hidden="true" />
                    </>
                  )}
                  <svg
                    className="ww-portal-divider"
                    viewBox="0 0 100 100"
                    preserveAspectRatio="none"
                    aria-hidden="true"
                  >
                    <line x1="0" y1="86" x2="100" y2="54" vectorEffect="non-scaling-stroke" />
                    <line
                      className="ww-portal-divider-glow"
                      x1="0"
                      y1="86"
                      x2="100"
                      y2="54"
                      pathLength={1}
                      vectorEffect="non-scaling-stroke"
                    />
                  </svg>
                  <div className="ww-portal-copy">
                    <h3>{t(code)}</h3>
                    <p className="ww-portal-meta">
                      <span>{category?.productCount ?? '—'} {t('productsCount')}</span>
                      <span className="ww-portal-arrow" aria-hidden="true">↗</span>
                    </p>
                  </div>
                </Link>
              </ScrollReveal>
            );
          })}
        </div>
      </section>

      <ScrollReveal>
        <div className="ww-trust">
          {[[ShieldCheck, 'authentic'], [Clock, 'reservation'], [Award, 'vipForever']].map(([Icon, key]) => {
            const Symbol = Icon as typeof Sun;
            const text = t(key as Parameters<typeof t>[0]);
            if (key === 'authentic' && hasCertificates) {
              return (
                <a key={String(key)} href="#chung-nhan-doi-tac" className="ww-trust-link">
                  <Symbol size={22} strokeWidth={1} aria-hidden="true" />
                  <p>{text}</p>
                </a>
              );
            }
            return (
              <div key={String(key)}>
                <Symbol size={22} strokeWidth={1} aria-hidden="true" />
                <p>{text}</p>
              </div>
            );
          })}
        </div>
      </ScrollReveal>

      {(!forestProducts || forestProducts.length > 0) && <section>
        <ScrollReveal>
          <div className="ww-section-head">
            <h2>{t('featured')}</h2>
            <Link className="ww-text-link" href="/san-pham">{t('viewAll')} ↗</Link>
          </div>
        </ScrollReveal>
        <StoreStates error={products.error} retry={products.retry} empty={products.data?.length === 0} />
        <BoneSkeleton name="store-home-featured" loading={products.loading} fixture={<DeckGridFixture count={4} />}>
          <div className="ww-product-grid ww-featured-grid">
            {forestProducts?.map((product, index) => (
              <ScrollReveal key={product.id} delayMs={index * 65}>
                <DeckCard product={product} />
              </ScrollReveal>
            ))}
          </div>
        </BoneSkeleton>
      </section>}

      {!!collector.data?.length && (
        <ScrollReveal>
          <section className="ww-panel ww-stack" aria-label={t('collectorShowcase')}>
            <h2>{t('collectorShowcase')}</h2>
            <div className="ww-product-grid ww-collector-grid">
              {collector.data.map(product => <div key={product.id} className="ww-stack">
                <span className="ww-collector-badge">{t(product.collectorBadge === 'OUT_OF_PRINT' ? 'collectorOutOfPrint' : 'collectorLimited')}</span>
                <DeckCard product={product} />
              </div>)}
            </div>
          </section>
        </ScrollReveal>
      )}

      <StudioCertificatesSection certificates={certificates.data} variant="home" />

      <div ref={reviewsAnchorRef} className="ww-reviews-anchor">
        {!!reviews.data?.length && (
          <ScrollReveal>
            <Reviews reviews={reviews.data} />
          </ScrollReveal>
        )}
      </div>
    </main>
  );
}
