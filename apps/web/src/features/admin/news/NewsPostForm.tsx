'use client';
import { useState } from 'react';
import { useLocale } from '@/features/account/AppProviders';
import { adminApi } from '@/lib/api/admin.api';
import { invalidateStoreConfig } from '@/features/catalog/useStoreConfig';
import { useAdminResource } from '../useAdmin';
import { useAuthForm } from '@/features/staff/useErp';
import { ErpState } from '@/components/admin/ErpUi';
import { Button } from '@/components/ui/Button';
import { Input } from '@/components/ui/Input';
import {
  CLOUDINARY_URL_PATTERN,
  SLUG_PATTERN,
  failValidation,
  isValidCloudinaryUrl,
  isValidLinkUrl,
  isValidSlug,
  toSlug,
} from '@/lib/validation';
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
  const slugLocked = Boolean(current && current.status !== 'DRAFT');
  const form = useAuthForm();
  const vouchers = useAdminResource(() => adminApi.list('vouchers', { limit: 100 }), 'news-vouchers');

  const [slug, setSlug] = useState(current?.slug ?? '');
  const [slugTouched, setSlugTouched] = useState(Boolean(current));
  const [type, setType] = useState<ShopPostType>(current?.type ?? 'NEWS');
  const [status, setStatus] = useState<ShopPostStatus>(current?.status ?? 'DRAFT');
  const [coverImageUrl, setCoverImageUrl] = useState(current?.coverImageUrl ?? '');
  const [voucherId, setVoucherId] = useState(current?.voucherId ?? '');
  const [ctaLabel, setCtaLabel] = useState(current?.ctaLabel ?? '');
  const [ctaUrl, setCtaUrl] = useState(current?.ctaUrl ?? '');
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

  const updateLocaleField = (field: keyof DraftLocaleContent, value: string) => {
    setTranslations((prev) => ({
      ...prev,
      [activeLocale]: { ...prev[activeLocale], [field]: value },
    }));
    if (activeLocale === 'vi' && field === 'title' && !slugTouched && !slugLocked) {
      setSlug(toSlug(value));
    }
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
          const cleanSlug = slug.trim();
          if (!isValidSlug(cleanSlug)) {
            failValidation('Slug chỉ gồm chữ thường a-z, số 0-9 và dấu gạch ngang.');
          }
          const cleanCover = coverImageUrl.trim() || null;
          if (cleanCover && !isValidCloudinaryUrl(cleanCover)) {
            failValidation('Ảnh bìa phải là URL HTTPS từ res.cloudinary.com.');
          }
          const cleanCtaUrl = ctaUrl.trim() || null;
          if (cleanCtaUrl && !isValidLinkUrl(cleanCtaUrl)) {
            failValidation('Đường dẫn nút phải bắt đầu bằng / hoặc https://.');
          }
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
            slug: cleanSlug,
            type,
            status,
            coverImageUrl: cleanCover,
            ctaLabel: ctaLabel.trim() || null,
            ctaUrl: cleanCtaUrl,
            voucherId: voucherId || null,
            publishedAt: isoPublishedAt,
            startsAt: isoStartsAt,
            endsAt: isoEndsAt,
            translations: filledTranslations,
          };

          if (current) {
            const { slug: nextSlug, ...rest } = payload;
            await adminApi.updatePost(current.id, slugLocked ? rest : { ...rest, slug: nextSlug });
          } else {
            await adminApi.createPost(payload);
          }
          invalidateStoreConfig();
          saved(copy('erpNewsSaved'));
        });
      }}
    >
      <div className="erp-heading">
        <h4>{current ? copy('erpNewsEdit') : copy('erpNewsNew')}</h4>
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

      <div className="erp-grid">
        <div>
          <Input
            label={copy('erpNewsSlug')}
            name="postSlug"
            value={slug}
            onChange={(e) => {
              setSlugTouched(true);
              setSlug(e.target.value);
            }}
            pattern={SLUG_PATTERN}
            maxLength={200}
            readOnly={slugLocked}
            required
          />
          {slugLocked && <small className="ww-muted">{copy('erpNewsSlugLockedHint')}</small>}
        </div>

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

      <div className="erp-grid">
        <div className="erp-form">
          <Input
            label={copy('erpNewsCoverUrl')}
            type="url"
            pattern={CLOUDINARY_URL_PATTERN}
            maxLength={2000}
            placeholder="https://res.cloudinary.com/..."
            value={coverImageUrl}
            onChange={(e) => setCoverImageUrl(e.target.value)}
          />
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
        </div>

        {coverImageUrl.trim() && (
          <div data-theme="dark" className="ww-media-frame erp-news-cover-preview">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={coverImageUrl.trim()} alt={translations.vi.title || slug} />
          </div>
        )}
      </div>

      <div className="erp-grid">
        <Input
          label={copy('erpNewsPublishedAt')}
          type="datetime-local"
          value={publishedAt}
          onChange={(e) => setPublishedAt(e.target.value)}
        />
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
        <Input
          label={copy('erpNewsCtaLabel')}
          maxLength={120}
          placeholder={copy('newsExploreNow')}
          value={ctaLabel}
          onChange={(e) => setCtaLabel(e.target.value)}
        />
        <Input
          label={copy('erpNewsCtaUrl')}
          maxLength={2000}
          placeholder="/san-pham?onSale=true"
          value={ctaUrl}
          onChange={(e) => setCtaUrl(e.target.value)}
        />
      </div>

      <div className="erp-panel erp-form">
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
      </div>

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
