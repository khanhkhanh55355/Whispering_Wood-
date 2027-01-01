'use client';
import { useState } from 'react';
import { ExternalLink } from 'lucide-react';
import { useLocale } from '@/features/account/AppProviders';
import { adminApi } from '@/lib/api/admin.api';
import { useAdminResource } from '../useAdmin';
import { ErpState, Pager, StatusBadge, type StatusTone } from '@/components/admin/ErpUi';
import { Button } from '@/components/ui/Button';
import { emitToast } from '@/lib/toast';
import {
  SHOP_POST_STATUSES,
  SHOP_POST_TYPES,
  formatNewsDate,
  postStatusMessageKey,
  postTypeMessageKey,
} from '@/features/news/newsHelpers';
import type { AdminShopPost, ShopPostStatus, ShopPostType } from '@/types/catalog.types';
import { NewsPostForm } from './NewsPostForm';

function postStatusTone(status: ShopPostStatus): StatusTone {
  if (status === 'PUBLISHED') return 'celestial';
  if (status === 'DRAFT') return 'gold';
  return 'rose';
}

export function NewsEditor({
  onPromoteToHero,
}: {
  onPromoteToHero: (postId: string) => void;
}) {
  const { t: copy, locale } = useLocale();
  const [page, setPage] = useState(1);
  const [statusFilter, setStatusFilter] = useState<ShopPostStatus | ''>('');
  const [typeFilter, setTypeFilter] = useState<ShopPostType | ''>('');
  const [search, setSearch] = useState('');
  const [selected, setSelected] = useState<AdminShopPost | 'new' | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const posts = useAdminResource(
    () =>
      adminApi.posts({
        page,
        limit: 20,
        status: statusFilter || undefined,
        type: typeFilter || undefined,
        q: search.trim() || undefined,
      }),
    `admin-posts:${page}:${statusFilter}:${typeFilter}:${search.trim()}`,
  );

  const rows = posts.data?.data ?? [];

  return (
    <section className="erp-panel erp-form" aria-labelledby="erp-news-heading">
      <div className="erp-heading">
        <div>
          <h2 id="erp-news-heading" className="text-2xl">
            {copy('erpNewsTitle')}
          </h2>
          <p className="ww-muted">{copy('erpNewsHint')}</p>
        </div>
        <Button onClick={() => setSelected('new')}>{copy('erpNewsAdd')}</Button>
      </div>

      <div className="erp-grid erp-news-filters">
        <input
          className="ww-input"
          type="search"
          placeholder={copy('erpNewsSearchPlaceholder')}
          value={search}
          onChange={(e) => {
            setSearch(e.target.value);
            setPage(1);
          }}
        />
        <select
          className="ww-input"
          value={statusFilter}
          aria-label={copy('erpNewsStatus')}
          onChange={(e) => {
            setStatusFilter(e.target.value as ShopPostStatus | '');
            setPage(1);
          }}
        >
          <option value="">{copy('erpNewsStatusAll')}</option>
          {SHOP_POST_STATUSES.map((st) => (
            <option key={st} value={st}>
              {copy(postStatusMessageKey(st))}
            </option>
          ))}
        </select>
        <select
          className="ww-input"
          value={typeFilter}
          aria-label={copy('erpNewsType')}
          onChange={(e) => {
            setTypeFilter(e.target.value as ShopPostType | '');
            setPage(1);
          }}
        >
          <option value="">{copy('newsAll')}</option>
          {SHOP_POST_TYPES.map((tp) => (
            <option key={tp} value={tp}>
              {copy(postTypeMessageKey(tp))}
            </option>
          ))}
        </select>
      </div>

      <ErpState {...posts} />
      {notice && <p role="status">{notice}</p>}

      {posts.data && (
        <>
          <div className="erp-table-wrap">
            <table className="erp-table">
              <thead>
                <tr>
                  <th>{copy('erpNewsPostTitle')}</th>
                  <th>{copy('erpNewsType')}</th>
                  <th>{copy('erpNewsLocalesCol')}</th>
                  <th>{copy('erp74')}</th>
                  <th>{copy('newsPublishedAt')}</th>
                  <th>{copy('erp75')}</th>
                </tr>
              </thead>
              <tbody>
                {rows.map((post) => {
                  const viTitle =
                    post.translations.find((t) => t.locale === 'vi')?.title ?? post.slug;
                  const hasVi = post.translations.some((t) => t.locale === 'vi' && t.title.trim());
                  const hasEn = post.translations.some((t) => t.locale === 'en' && t.title.trim());
                  return (
                    <tr key={post.id}>
                      <td>
                        <div className="erp-banner-cell">
                          {post.coverImageUrl && (
                            <div data-theme="dark" className="ww-media-frame erp-banner-thumb">
                              {/* eslint-disable-next-line @next/next/no-img-element */}
                              <img src={post.coverImageUrl} alt={viTitle} />
                            </div>
                          )}
                          <div>
                            <strong>{viTitle}</strong>
                            <p className="ww-muted">/tin-tuc/{post.slug}</p>
                            {post.voucher && (
                              <small className="ww-muted">Voucher: {post.voucher.code}</small>
                            )}
                          </div>
                        </div>
                      </td>
                      <td>{copy(postTypeMessageKey(post.type))}</td>
                      <td>
                        <div className="erp-actions">
                          <StatusBadge tone={hasVi ? 'celestial' : 'neutral'}>VI</StatusBadge>
                          <StatusBadge tone={hasEn ? 'celestial' : 'neutral'}>EN</StatusBadge>
                        </div>
                      </td>
                      <td>
                        <StatusBadge tone={postStatusTone(post.status)}>
                          {copy(postStatusMessageKey(post.status))}
                        </StatusBadge>
                      </td>
                      <td className="tabular-nums">
                        {formatNewsDate(post.publishedAt ?? post.createdAt, locale)}
                        {post.endsAt && (
                          <div className="ww-muted">→ {formatNewsDate(post.endsAt, locale)}</div>
                        )}
                      </td>
                      <td>
                        <div className="erp-actions">
                          <Button variant="secondary" onClick={() => setSelected(post)}>
                            {copy('erp187')}
                          </Button>
                          {post.status === 'PUBLISHED' && (
                            <>
                              <Button
                                variant="secondary"
                                onClick={() => onPromoteToHero(post.id)}
                              >
                                {copy('erpNewsSendToHero')}
                              </Button>
                              <a
                                className="ww-button erp-icon-link"
                                data-variant="secondary"
                                href={`/tin-tuc/${post.slug}`}
                                target="_blank"
                                rel="noreferrer"
                                title={copy('erpNewsViewLive')}
                                aria-label={`${copy('erpNewsViewLive')}: ${viTitle}`}
                              >
                                <ExternalLink size={13} aria-hidden="true" />
                              </a>
                            </>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
            {!rows.length && <p className="erp-panel">{copy('erpNewsEmpty')}</p>}
          </div>
          <Pager
            page={page}
            onPage={setPage}
            total={posts.data.meta?.total ?? 0}
          />
        </>
      )}

      {selected && (
        <NewsPostForm
          key={selected === 'new' ? 'new' : selected.id}
          post={selected}
          close={() => setSelected(null)}
          onPromoteToHero={onPromoteToHero}
          saved={(message) => {
            setSelected(null);
            posts.retry();
            setNotice(message);
            emitToast({ message, tone: 'celestial' });
          }}
        />
      )}
    </section>
  );
}
