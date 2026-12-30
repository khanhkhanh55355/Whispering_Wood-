'use client';
import Link from 'next/link';
import { useState } from 'react';
import { ArrowLeft, Calendar, Check, Clock, Copy, Tag } from 'lucide-react';
import { useLocale } from '@/features/account/AppProviders';
import { useResource } from '@/features/catalog/useResource';
import { catalogApi } from '@/lib/api/catalog.api';
import { safeHeroHref } from '@/features/catalog/heroBanner';
import { formatMoney } from '@/lib/format';
import { emitToast } from '@/lib/toast';
import { Button } from '@/components/ui/Button';
import { ProgressiveImage } from '@/components/ui/ProgressiveImage';
import { StoreStates } from '@/components/store/StoreStates';
import { MarkdownContent } from '@/components/store/MarkdownContent';
import type { PublicPostDetail } from '@/types/catalog.types';
import {
  campaignStateMessageKey,
  formatNewsDate,
  formatNewsDateTime,
  postTypeMessageKey,
} from './newsHelpers';

export function NewsDetailPage({
  slug,
  initialPost,
}: {
  slug: string;
  initialPost?: PublicPostDetail;
}) {
  const { t, locale } = useLocale();
  const [copiedCode, setCopiedCode] = useState(false);

  const resource = useResource(
    () => catalogApi.post(slug, locale).then((res) => res.data),
    `post:${slug}:${locale}`,
    true,
    { initialData: locale === 'vi' ? initialPost : undefined },
  );

  const post = resource.data;
  const ctaLink = post?.ctaUrl ? safeHeroHref(post.ctaUrl) : null;

  const handleCopyVoucher = async (code: string) => {
    try {
      await navigator.clipboard.writeText(code);
      setCopiedCode(true);
      emitToast({ message: t('newsVoucherCopied'), tone: 'celestial' });
      window.setTimeout(() => setCopiedCode(false), 2000);
    } catch {
      emitToast({ message: code, tone: 'celestial' });
    }
  };

  return (
    <main className="ww-store-page ww-stack ww-news-detail-page">
      <nav className="ww-breadcrumb" aria-label="Breadcrumb">
        <Link href="/">{t('home')}</Link>
        <span aria-hidden="true">/</span>
        <Link href="/tin-tuc">{t('newsNav')}</Link>
        {post && (
          <>
            <span aria-hidden="true">/</span>
            <span aria-current="page">{post.title}</span>
          </>
        )}
      </nav>

      <StoreStates
        loading={resource.loading && !post}
        error={resource.error}
        retry={resource.retry}
        empty={!resource.loading && !resource.error && !post}
        emptyMessage="newsNotFound"
      />

      {post && (
        <article className="ww-panel ww-news-article">
          <header className="ww-news-article-header">
            <div className="ww-news-badges">
              <span className="ww-news-badge" data-type={post.type}>
                {t(postTypeMessageKey(post.type))}
              </span>
              {post.campaignState && (
                <span className="ww-news-badge" data-state={post.campaignState}>
                  {t(campaignStateMessageKey(post.campaignState))}
                </span>
              )}
            </div>
            <h1>{post.title}</h1>
            {post.excerpt && <p className="ww-muted ww-news-article-excerpt">{post.excerpt}</p>}
            <div className="ww-news-article-meta tabular-nums">
              <span className="ww-news-date">
                <Calendar size={14} aria-hidden="true" />
                {t('newsPublishedAt')}: {formatNewsDate(post.publishedAt, locale)}
              </span>
              {(post.startsAt || post.endsAt) && (
                <span className="ww-news-date">
                  <Clock size={14} aria-hidden="true" />
                  {t('newsPeriodLabel')}:{' '}
                  {post.startsAt ? formatNewsDateTime(post.startsAt, locale) : '—'} →{' '}
                  {post.endsAt ? formatNewsDateTime(post.endsAt, locale) : '—'}
                </span>
              )}
            </div>
          </header>

          {post.coverImageUrl && (
            <div data-theme="dark" className="ww-media-frame ww-news-article-cover">
              <ProgressiveImage
                src={post.coverImageUrl}
                cloudinaryWidth={1280}
                alt={post.title}
                loading="eager"
                fetchPriority="high"
              />
            </div>
          )}

          {post.voucher && (
            <aside className="ww-news-voucher" aria-label={t('newsVoucherTitle')}>
              <div className="ww-news-voucher-info">
                <p className="ww-eyebrow">
                  <Tag size={13} aria-hidden="true" /> {t('newsVoucherTitle')}
                </p>
                <div className="ww-news-voucher-code-row">
                  <strong className="ww-news-voucher-code tabular-nums">{post.voucher.code}</strong>
                  <span className="ww-news-voucher-value tabular-nums">
                    {post.voucher.discountType === 'PERCENT'
                      ? `-${post.voucher.discountValue}%`
                      : `-${formatMoney(post.voucher.discountValue, locale)}`}
                    {post.voucher.maxDiscount
                      ? ` (${t('newsVoucherMaxDiscount')} ${formatMoney(post.voucher.maxDiscount, locale)})`
                      : ''}
                  </span>
                </div>
                <p className="ww-muted ww-news-voucher-terms tabular-nums">
                  {post.voucher.minOrderValue > 0 && (
                    <>
                      {t('newsVoucherMinOrder')} {formatMoney(post.voucher.minOrderValue, locale)} ·{' '}
                    </>
                  )}
                  {t('newsVoucherUntil')} {formatNewsDateTime(post.voucher.endAt, locale)}
                </p>
                <p className="ww-muted ww-news-voucher-note">{t('newsVoucherRuleNote')}</p>
              </div>
              <Button
                variant="secondary"
                onClick={() => {
                  void handleCopyVoucher(post.voucher!.code);
                }}
              >
                {copiedCode ? <Check size={15} aria-hidden="true" /> : <Copy size={15} aria-hidden="true" />}
                <span>{copiedCode ? t('newsVoucherCopied') : t('newsVoucherCopy')}</span>
              </Button>
            </aside>
          )}

          <div className="ww-news-article-body">
            <MarkdownContent markdown={post.bodyMarkdown} allowCloudinaryImages />
          </div>

          <footer className="ww-news-article-footer">
            <Link className="ww-button" data-variant="secondary" href="/tin-tuc">
              <ArrowLeft size={15} aria-hidden="true" />
              <span>{t('newsBackToList')}</span>
            </Link>
            {ctaLink &&
              (ctaLink.external ? (
                <a
                  className="ww-button"
                  href={ctaLink.href}
                  target="_blank"
                  rel="noopener noreferrer"
                >
                  {post.ctaLabel || t('newsExploreNow')} ↗
                </a>
              ) : (
                <Link className="ww-button" href={ctaLink.href}>
                  {post.ctaLabel || t('newsExploreNow')} ↗
                </Link>
              ))}
          </footer>
        </article>
      )}
    </main>
  );
}
