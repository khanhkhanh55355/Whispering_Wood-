'use client';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { Calendar, Tag } from 'lucide-react';
import { useLocale } from '@/features/account/AppProviders';
import { useResource } from '@/features/catalog/useResource';
import { catalogApi } from '@/lib/api/catalog.api';
import { StoreStates } from '@/components/store/StoreStates';
import { ProgressiveImage } from '@/components/ui/ProgressiveImage';
import { Button } from '@/components/ui/Button';
import type { PublicPostSummary, ShopPostType } from '@/types/catalog.types';
import {
  SHOP_POST_TYPES,
  campaignStateMessageKey,
  formatNewsDate,
  parseShopPostType,
  postTypeMessageKey,
} from './newsHelpers';

const NEWS_PAGE_LIMIT = 12;
const DEFAULT_POST_COVER = '/assets/placeholders/deck-placeholder.png';

export interface NewsListPageProps {
  initialPosts?: PublicPostSummary[];
  initialTotal?: number;
  initialType?: ShopPostType;
  initialPage?: number;
}

export function NewsListPage({
  initialPosts,
  initialTotal,
  initialType,
  initialPage = 1,
}: NewsListPageProps = {}) {
  const { t, locale } = useLocale();
  const router = useRouter();
  const searchParams = useSearchParams();

  const activeType = parseShopPostType(searchParams.get('type')) ?? initialType;
  const rawPage = Number(searchParams.get('page') ?? initialPage);
  const page = Number.isInteger(rawPage) && rawPage >= 1 ? rawPage : 1;

  const canUseInitial =
    locale === 'vi' &&
    activeType === initialType &&
    page === initialPage &&
    initialPosts !== undefined;

  const resource = useResource(
    () => catalogApi.posts({ locale, type: activeType, page, limit: NEWS_PAGE_LIMIT }),
    `news:${locale}:${activeType ?? 'all'}:${page}`,
    true,
    {
      initialData: canUseInitial
        ? {
            success: true as const,
            data: initialPosts,
            meta: { page, limit: NEWS_PAGE_LIMIT, total: initialTotal ?? initialPosts.length },
          }
        : undefined,
    },
  );

  const items = resource.data?.data ?? [];
  const total = resource.data?.meta?.total ?? items.length;
  const totalPages = Math.max(1, Math.ceil(total / NEWS_PAGE_LIMIT));

  const navigate = (nextType?: ShopPostType, nextPage = 1) => {
    const qs = new URLSearchParams();
    if (nextType) qs.set('type', nextType);
    if (nextPage > 1) qs.set('page', String(nextPage));
    const query = qs.toString();
    router.push(query ? `/tin-tuc?${query}` : '/tin-tuc');
  };

  return (
    <main className="ww-store-page ww-stack ww-news-page">
      <header className="ww-panel ww-news-hero">
        <p className="ww-eyebrow">{t('newsNav')}</p>
        <h1>{t('newsTitle')}</h1>
        <p className="ww-muted">{t('newsIntro')}</p>
        <div className="ww-news-filters" role="tablist" aria-label={t('newsTitle')}>
          <button
            type="button"
            role="tab"
            aria-selected={!activeType}
            className="ww-filter-chip"
            data-active={!activeType ? 'true' : undefined}
            onClick={() => navigate(undefined, 1)}
          >
            {t('newsAll')}
          </button>
          {SHOP_POST_TYPES.map((type) => (
            <button
              key={type}
              type="button"
              role="tab"
              aria-selected={activeType === type}
              className="ww-filter-chip"
              data-active={activeType === type ? 'true' : undefined}
              onClick={() => navigate(type, 1)}
            >
              {t(postTypeMessageKey(type))}
            </button>
          ))}
        </div>
      </header>

      <StoreStates
        loading={resource.loading && !items.length}
        error={resource.error}
        retry={resource.retry}
        empty={!resource.loading && !resource.error && items.length === 0}
        emptyMessage="newsEmpty"
      />

      {items.length > 0 && (
        <section className="ww-news-grid" aria-label={t('newsTitle')}>
          {items.map((post) => (
            <article key={post.id} className="ww-panel ww-news-card">
              <Link href={`/tin-tuc/${post.slug}`} className="ww-news-card-link">
                <div data-theme="dark" className="ww-media-frame ww-news-card-media">
                  <ProgressiveImage
                    src={post.coverImageUrl || DEFAULT_POST_COVER}
                    cloudinaryWidth={720}
                    alt={post.title}
                    loading="lazy"
                  />
                </div>
                <div className="ww-news-card-body">
                  <div className="ww-news-badges">
                    <span className="ww-news-badge" data-type={post.type}>
                      {t(postTypeMessageKey(post.type))}
                    </span>
                    {post.campaignState && (
                      <span className="ww-news-badge" data-state={post.campaignState}>
                        {t(campaignStateMessageKey(post.campaignState))}
                      </span>
                    )}
                    {post.hasActiveVoucher && (
                      <span className="ww-news-badge" data-tone="voucher">
                        <Tag size={12} aria-hidden="true" />
                        {t('newsVoucherHasBadge')}
                      </span>
                    )}
                  </div>
                  <h2 className="ww-news-card-title">{post.title}</h2>
                  {post.excerpt && <p className="ww-muted ww-news-card-excerpt">{post.excerpt}</p>}
                  <div className="ww-news-card-meta">
                    <span className="ww-news-date tabular-nums">
                      <Calendar size={13} aria-hidden="true" />
                      {formatNewsDate(post.publishedAt, locale)}
                    </span>
                    <span className="ww-text-link">{t('newsReadMore')} ↗</span>
                  </div>
                </div>
              </Link>
            </article>
          ))}
        </section>
      )}

      {totalPages > 1 && (
        <nav className="ww-news-pager" aria-label="Pagination">
          <Button
            variant="secondary"
            disabled={page <= 1}
            onClick={() => navigate(activeType, page - 1)}
          >
            ← {t('prevSlide')}
          </Button>
          <span className="ww-muted tabular-nums">
            {page} / {totalPages}
          </span>
          <Button
            variant="secondary"
            disabled={page >= totalPages}
            onClick={() => navigate(activeType, page + 1)}
          >
            {t('nextSlide')} →
          </Button>
        </nav>
      )}
    </main>
  );
}
