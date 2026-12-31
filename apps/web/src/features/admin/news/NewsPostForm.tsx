'use client';
import { useMemo, useState } from 'react';
import { X } from 'lucide-react';
import { useLocale } from '@/features/account/AppProviders';
import { adminApi } from '@/lib/api/admin.api';
import { invalidateStoreConfig } from '@/features/catalog/useStoreConfig';
import { useAdminResource } from '../useAdmin';
import { useAuthForm } from '@/features/staff/useErp';
import { ErpState } from '@/components/admin/ErpUi';
import { Button } from '@/components/ui/Button';
import { Input } from '@/components/ui/Input';
import { HTTPS_URL_PATTERN, failValidation } from '@/lib/validation';
import {
  SHOP_POST_STATUSES,
  SHOP_POST_TYPES,
  isoToLocalDateTimeInput,
  localDateTimeInputToIso,
  postStatusMessageKey,
  postTypeMessageKey,
} from '@/features/news/newsHelpers';
import type {
  AdminShopPost,
  ShopPostInput,
  ShopPostStatus,
  ShopPostType,
} from '@/types/catalog.types';
import type { Locale } from '@/types/common.types';
import { uploadScopedImage } from '../media/uploadScopedImage';
import { MarkdownEditorField } from './MarkdownToolbar';
import {
  STATIC_CTA_PRESETS,
  buildCtaUrl,
  defaultCtaButtonKey,
  parseCtaDestination,
  type NewsCtaKind,
} from './ctaPresets';

const ALL_LOCALES: readonly Locale[] = ['vi', 'en', 'zh', 'ko'];

type DraftLocaleContent = { title: string; excerpt: string; bodyMarkdown: string };

function buildInitialTranslations(post?: AdminShopPost): Record<Locale, DraftLocaleContent> {
  const byLocale = new Map(post?.translations.map((item) => [item.locale, item]));
  return {
    vi: {
      title: byLocale.get('vi')?.title ?? '',
      excerpt: byLocale.get('vi')?.excerpt ?? '',
      bodyMarkdown: byLocale.get('vi')?.bodyMarkdown ?? '',
    },
    en: {
      title: byLocale.get('en')?.title ?? '',
      excerpt: byLocale.get('en')?.excerpt ?? '',
      bodyMarkdown: byLocale.get('en')?.bodyMarkdown ?? '',
    },
    zh: {
      title: byLocale.get('zh')?.title ?? '',
      excerpt: byLocale.get('zh')?.excerpt ?? '',
      bodyMarkdown: byLocale.get('zh')?.bodyMarkdown ?? '',
    },
    ko: {
      title: byLocale.get('ko')?.title ?? '',
      excerpt: byLocale.get('ko')?.excerpt ?? '',
      bodyMarkdown: byLocale.get('ko')?.bodyMarkdown ?? '',
    },
  };
}

export function NewsPostForm({
  post,
  close,
  saved,
  onPromoteToHero,
}: {
  post: AdminShopPost | 'new';
  close: () => void;
  saved: (message: string) => void;
  onPromoteToHero?: (postId: string) => void;
}) {
  const { t: copy, label } = useLocale();
  const current = post === 'new' ? undefined : post;
  const form = useAuthForm();
  const vouchers = useAdminResource(() => adminApi.list('vouchers', { limit: 100 }), 'news-vouchers');

  const initialCta = useMemo(() => parseCtaDestination(current?.ctaUrl), [current?.ctaUrl]);

  const [type, setType] = useState<ShopPostType>(current?.type ?? 'NEWS');
  const [status, setStatus] = useState<ShopPostStatus>(current?.status ?? 'DRAFT');
  const [coverImageUrl, setCoverImageUrl] = useState(current?.coverImageUrl ?? '');
  const [voucherId, setVoucherId] = useState(current?.voucherId ?? '');
  const [ctaKind, setCtaKind] = useState<NewsCtaKind>(initialCta.kind);
  const [ctaProductSlugs, setCtaProductSlugs] = useState<string[]>(initialCta.productSlugs);
  const [ctaComboSlug, setCtaComboSlug] = useState(initialCta.comboSlug);
  const [ctaExternalUrl, setCtaExternalUrl] = useState(initialCta.externalUrl);
  const [ctaLabel, setCtaLabel] = useState(current?.ctaLabel ?? '');
  const [ctaLabelTouched, setCtaLabelTouched] = useState(Boolean(current?.ctaLabel));
  const [productSearch, setProductSearch] = useState('');
  const [publishedAt, setPublishedAt] = useState(isoToLocalDateTimeInput(current?.publishedAt));
  const [startsAt, setStartsAt] = useState(isoToLocalDateTimeInput(current?.startsAt));
  const [endsAt, setEndsAt] = useState(isoToLocalDateTimeInput(current?.endsAt));
  const [activeLocale, setActiveLocale] = useState<Locale>('vi');
  const [translations, setTranslations] = useState<Record<Locale, DraftLocaleContent>>(() =>
    buildInitialTranslations(current),
  );
  const [uploadingCover, setUploadingCover] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [editorError, setEditorError] = useState<string | null>(null);

  const productsRes = useAdminResource(
    () => adminApi.list('products', { limit: 100 }),
    'news-cta-products',
    ctaKind === 'product_group',
  );
  const combosRes = useAdminResource(
    () => adminApi.list('combos', { limit: 100 }),
    'news-cta-combos',
    ctaKind === 'combo_item',
  );

  const allProducts = useMemo(
    () => (productsRes.data?.data ?? []).filter((p) => p.isPublished),
    [productsRes.data],
  );
  const filteredProducts = useMemo(() => {
    const q = productSearch.trim().toLowerCase();
    if (!q) return allProducts;
    return allProducts.filter(
      (p) =>
        p.titleVi.toLowerCase().includes(q) ||
        p.titleEn.toLowerCase().includes(q) ||
        p.slug.toLowerCase().includes(q),
    );
  }, [allProducts, productSearch]);
  const productTitleBySlug = useMemo(
    () => new Map(allProducts.map((p) => [p.slug, p.titleVi])),
    [allProducts],
  );
  const publishedCombos = useMemo(
    () => (combosRes.data?.data ?? []).filter((c) => c.isPublished),
    [combosRes.data],
  );

  const updateLocaleField = (field: keyof DraftLocaleContent, value: string) => {
    setTranslations((prev) => ({
      ...prev,
      [activeLocale]: { ...prev[activeLocale], [field]: value },
    }));
  };

  const handleCtaKindChange = (nextKind: NewsCtaKind) => {
    setCtaKind(nextKind);
    if (nextKind === 'none') {
      setCtaLabel('');
      setCtaLabelTouched(false);
      return;
    }
    if (!ctaLabelTouched || !ctaLabel.trim()) {
      const key = defaultCtaButtonKey(nextKind);
      if (key) setCtaLabel(copy(key));
    }
  };

  const toggleProductSlug = (slug: string) => {
    setCtaProductSlugs((prev) => {
      if (prev.includes(slug)) return prev.filter((item) => item !== slug);
      if (prev.length >= 30) return prev;
      return [...prev, slug];
    });
  };

  const handleCoverUpload = (file?: File) => {
    if (!file) return;
    setUploadingCover(true);
    void form
      .run(async () => {
        const url = await uploadScopedImage(file, 'post', copy('imageFileOnly'));
        setCoverImageUrl(url);
      })
      .finally(() => setUploadingCover(false));
  };

  const activeVouchers = vouchers.data?.data ?? [];

  return (
    <form
      className="erp-panel erp-form"
      onSubmit={(e) => {
        e.preventDefault();
        setEditorError(null);
        void form.run(async () => {
          const resolvedCtaUrl = buildCtaUrl({
            kind: ctaKind,
            productSlugs: ctaProductSlugs,
            comboSlug: ctaComboSlug,
            externalUrl: ctaExternalUrl,
          });
          const isoPublishedAt = localDateTimeInputToIso(publishedAt);
          const isoStartsAt = localDateTimeInputToIso(startsAt);
          const isoEndsAt = localDateTimeInputToIso(endsAt);
          if (isoStartsAt && isoEndsAt && Date.parse(isoEndsAt) <= Date.parse(isoStartsAt)) {
            failValidation('Thời gian kết thúc chương trình phải sau thời gian bắt đầu.');
          }

          const filledTranslations: ShopPostInput['translations'] = [];
          for (const loc of ALL_LOCALES) {
            const row = translations[loc];
            const tTitle = row.title.trim();
            const tExcerpt = row.excerpt.trim();
            const tBody = row.bodyMarkdown.trim();
            if (!tTitle && !tExcerpt && !tBody) continue;
            if (!tTitle || !tBody) {
              failValidation(
                `Bản dịch ${label(loc)} cần nhập đủ cả Tiêu đề và Nội dung (hoặc xóa trống để dùng tiếng Việt).`,
              );
            }
            filledTranslations.push({
              locale: loc,
              title: tTitle,
              excerpt: tExcerpt || null,
              bodyMarkdown: tBody,
            });
          }
          if (!filledTranslations.some((row) => row.locale === 'vi')) {
            failValidation('Bài viết bắt buộc có đầy đủ Tiêu đề và Nội dung tiếng Việt.');
          }

          const payload: ShopPostInput = {
            type,
            status,
            coverImageUrl: coverImageUrl.trim() || null,
            ctaLabel: resolvedCtaUrl ? ctaLabel.trim() || null : null,
            ctaUrl: resolvedCtaUrl,
            voucherId: voucherId || null,
            publishedAt: isoPublishedAt,
            startsAt: isoStartsAt,
            endsAt: isoEndsAt,
            translations: filledTranslations,
          };

          if (current) {
            await adminApi.updatePost(current.id, payload);
          } else {
            await adminApi.createPost(payload);
          }
          invalidateStoreConfig();
          saved(copy('erpNewsSaved'));
        });
      }}
    >
      <div className="erp-heading">
        <div>
          <h4>{current ? copy('erpNewsEdit') : copy('erpNewsNew')}</h4>
          {current && <small className="ww-muted">/tin-tuc/{current.slug}</small>}
        </div>
        {current && current.status === 'PUBLISHED' && onPromoteToHero && (
          <Button
            type="button"
            variant="secondary"
            onClick={() => onPromoteToHero(current.id)}
          >
            {copy('erpNewsSendToHero')}
          </Button>
        )}
      </div>

      <section className="erp-section-group">
        <h5 className="erp-section-title">{copy('erpNewsSecContent')}</h5>
        <div className="erp-actions">
          {ALL_LOCALES.map((loc) => (
            <button
              key={loc}
              type="button"
              className={`erp-tab${activeLocale === loc ? ' erp-selected' : ''}`}
              aria-pressed={activeLocale === loc}
              onClick={() => setActiveLocale(loc)}
            >
              {label(loc)}
              {loc === 'vi' ? ' *' : translations[loc].title.trim() ? ' ✓' : ''}
            </button>
          ))}
        </div>

        <Input
          label={`${copy('erpNewsPostTitle')} (${label(activeLocale)})`}
          value={translations[activeLocale].title}
          onChange={(e) => updateLocaleField('title', e.target.value)}
          maxLength={255}
          required={activeLocale === 'vi'}
        />

        <label>
          {`${copy('erpNewsExcerpt')} (${label(activeLocale)})`}
          <textarea
            className="ww-input"
            rows={2}
            maxLength={600}
            value={translations[activeLocale].excerpt}
            onChange={(e) => updateLocaleField('excerpt', e.target.value)}
          />
        </label>

        <MarkdownEditorField
          label={`${copy('erpNewsBody')} (${label(activeLocale)})`}
          value={translations[activeLocale].bodyMarkdown}
          onChange={(val) => updateLocaleField('bodyMarkdown', val)}
          disabled={form.busy}
          onError={(msg) => setEditorError(msg)}
        />
      </section>

      <section className="erp-section-group">
        <h5 className="erp-section-title">{copy('erpNewsSecDisplay')}</h5>
        <div className="erp-grid">
          <label>
            {copy('erpNewsType')}
            <select
              className="ww-input"
              value={type}
              onChange={(e) => setType(e.target.value as ShopPostType)}
            >
              {SHOP_POST_TYPES.map((item) => (
                <option key={item} value={item}>
                  {copy(postTypeMessageKey(item))}
                </option>
              ))}
            </select>
          </label>

          <label>
            {copy('erpNewsStatus')}
            <select
              className="ww-input"
              value={status}
              onChange={(e) => setStatus(e.target.value as ShopPostStatus)}
            >
              {SHOP_POST_STATUSES.map((item) => (
                <option key={item} value={item}>
                  {copy(postStatusMessageKey(item))}
                </option>
              ))}
            </select>
          </label>
        </div>

        <label>
          {uploadingCover ? copy('uploadingImage') : copy('erpNewsCoverUpload')}
          <input
            type="file"
            className="ww-input"
            accept="image/jpeg,image/png,image/webp"
            disabled={form.busy || uploadingCover}
            onChange={(e) => {
              handleCoverUpload(e.target.files?.[0]);
              e.target.value = '';
            }}
          />
        </label>

        {coverImageUrl.trim() && (
          <div className="erp-media-card erp-panel erp-news-cover-card">
            <div data-theme="dark" className="ww-media-frame erp-news-cover-preview">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={coverImageUrl.trim()} alt={translations.vi.title || copy('erpNewsNew')} />
            </div>
            <div className="erp-actions">
              <Button
                type="button"
                variant="secondary"
                disabled={form.busy || uploadingCover}
                onClick={() => setCoverImageUrl('')}
              >
                {copy('erp200')}
              </Button>
            </div>
          </div>
        )}
      </section>

      <section className="erp-section-group">
        <h5 className="erp-section-title">{copy('erpNewsSecPromo')}</h5>
        <div className="erp-grid">
          <label>
            {copy('erpNewsVoucher')}
            <select
              className="ww-input"
              value={voucherId}
              onChange={(e) => setVoucherId(e.target.value)}
            >
              <option value="">{copy('erpNewsVoucherNone')}</option>
              {activeVouchers.map((v) => (
                <option key={v.id} value={v.id}>
                  {v.code} ({v.isActive ? copy('erp238') : copy('erp239')})
                </option>
              ))}
            </select>
          </label>

          <label>
            {copy('erpNewsCtaDest')}
            <select
              className="ww-input"
              value={ctaKind}
              onChange={(e) => handleCtaKindChange(e.target.value as NewsCtaKind)}
            >
              <option value="none">{copy('erpCtaOptNone')}</option>
              {STATIC_CTA_PRESETS.map((preset) => (
                <option key={preset.kind} value={preset.kind}>
                  {copy(preset.labelKey)}
                </option>
              ))}
              <option value="product_group">{copy('erpCtaOptProductGroup')}</option>
              <option value="combo_item">{copy('erpCtaOptComboItem')}</option>
              <option value="external">{copy('erpCtaOptExternal')}</option>
            </select>
          </label>
        </div>

        {ctaKind !== 'none' && (
          <Input
            label={copy('erpNewsCtaLabel')}
            maxLength={120}
            placeholder={copy('newsExploreNow')}
            value={ctaLabel}
            onChange={(e) => {
              setCtaLabelTouched(true);
              setCtaLabel(e.target.value);
            }}
          />
        )}

        {ctaKind === 'product_group' && (
          <div className="erp-cta-group">
            <small className="ww-muted">{copy('erpCtaProductGroupHint')}</small>
            <input
              type="search"
              className="ww-input"
              placeholder={copy('erpCtaSearchProducts')}
              value={productSearch}
              onChange={(e) => setProductSearch(e.target.value)}
            />
            {ctaProductSlugs.length > 0 && (
              <div className="erp-cta-chips">
                <span className="ww-muted tabular-nums">
                  {copy('erpCtaSelectedCount')}: {ctaProductSlugs.length}/30
                </span>
                {ctaProductSlugs.map((slug) => (
                  <button
                    key={slug}
                    type="button"
                    className="erp-cta-chip"
                    onClick={() => toggleProductSlug(slug)}
                  >
                    <span>{productTitleBySlug.get(slug) ?? slug}</span>
                    <X size={13} aria-hidden="true" />
                  </button>
                ))}
              </div>
            )}
            <ErpState loading={productsRes.loading} error={productsRes.error} retry={productsRes.retry} />
            {productsRes.data && (
              <div className="erp-picker-list" role="group" aria-label={copy('erpCtaOptProductGroup')}>
                {filteredProducts.map((p) => {
                  const checked = ctaProductSlugs.includes(p.slug);
                  return (
                    <label key={p.id} className="erp-picker-item erp-picker-check">
                      <input
                        type="checkbox"
                        checked={checked}
                        disabled={!checked && ctaProductSlugs.length >= 30}
                        onChange={() => toggleProductSlug(p.slug)}
                      />
                      <span>{p.titleVi}</span>
                    </label>
                  );
                })}
                {!filteredProducts.length && <p className="ww-muted">{copy('erp243')}</p>}
              </div>
            )}
          </div>
        )}

        {ctaKind === 'combo_item' && (
          <label>
            {copy('erpCtaSelectCombo')}
            <select
              className="ww-input"
              value={ctaComboSlug}
              onChange={(e) => setCtaComboSlug(e.target.value)}
              required
            >
              <option value="">—</option>
              {publishedCombos.map((combo) => (
                <option key={combo.id} value={combo.slug}>
                  {combo.titleVi}
                </option>
              ))}
            </select>
          </label>
        )}

        {ctaKind === 'external' && (
          <Input
            label={copy('erpCtaExternalUrl')}
            type="url"
            pattern={HTTPS_URL_PATTERN}
            maxLength={2000}
            placeholder="https://..."
            value={ctaExternalUrl}
            onChange={(e) => setCtaExternalUrl(e.target.value)}
            required
          />
        )}
      </section>

      <section className="erp-section-group">
        <h5 className="erp-section-title">{copy('erpNewsSecSchedule')}</h5>
        <div className="erp-grid">
          <Input
            label={copy('erpNewsStartsAt')}
            type="datetime-local"
            value={startsAt}
            onChange={(e) => setStartsAt(e.target.value)}
          />
          <Input
            label={copy('erpNewsEndsAt')}
            type="datetime-local"
            value={endsAt}
            onChange={(e) => setEndsAt(e.target.value)}
          />
        </div>
        <Input
          label={copy('erpNewsPublishedAt')}
          type="datetime-local"
          value={publishedAt}
          onChange={(e) => setPublishedAt(e.target.value)}
        />
      </section>

      {editorError && (
        <p className="ww-error" role="alert">
          {editorError}
        </p>
      )}
      <ErpState error={form.error} />

      {current && confirmDelete && current.activeBannerCount > 0 && (
        <p className="ww-error" role="alert">
          {copy('erpNewsDeleteBannerWarn')}
        </p>
      )}

      <div className="erp-actions">
        <Button type="submit" state={form.busy ? 'loading' : 'default'}>
          {copy('erpNewsSave')}
        </Button>
        <Button type="button" variant="secondary" disabled={form.busy} onClick={close}>
          {copy('erp315')}
        </Button>
        {current && !confirmDelete && (
          <Button
            type="button"
            variant="secondary"
            disabled={form.busy}
            onClick={() => setConfirmDelete(true)}
          >
            {copy('erpNewsDelete')}
          </Button>
        )}
        {current && confirmDelete && (
          <>
            <Button
              type="button"
              disabled={form.busy}
              onClick={() => {
                void form.run(async () => {
                  await adminApi.deletePost(current.id);
                  invalidateStoreConfig();
                  saved(copy('erpNewsDeleted'));
                });
              }}
            >
              {copy('erp202')}
            </Button>
            <Button
              type="button"
              variant="secondary"
              disabled={form.busy}
              onClick={() => setConfirmDelete(false)}
            >
              {copy('erp204')}
            </Button>
          </>
        )}
      </div>
    </form>
  );
}
