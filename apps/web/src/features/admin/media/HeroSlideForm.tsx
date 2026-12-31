"use client";
import { useEffect, useRef, useState } from "react";
import { useLocale } from "@/features/account/AppProviders";
import { adminApi } from "@/lib/api/admin.api";
import { invalidateStoreConfig } from "@/features/catalog/useStoreConfig";
import { useAdminResource } from "../useAdmin";
import { useAuthForm } from "@/features/staff/useErp";
import { ErpState } from "@/components/admin/ErpUi";
import { Button } from "@/components/ui/Button";
import { Input } from "@/components/ui/Input";
import {
  CLOUDINARY_URL_PATTERN,
  MAX_INT,
  failValidation,
  isValidCloudinaryUrl,
  isValidLinkUrl,
  requireTrimmed,
} from "@/lib/validation";
import {
  BANNER_TRANSLATION_LOCALES,
  normalizeBannerTranslations,
  resolveBannerText,
  type BannerTranslationLocale,
} from "@/features/catalog/heroBanner";
import { isoToLocalDateTimeInput, localDateTimeInputToIso } from "@/features/news/newsHelpers";
import type { AdminShopPost, Banner, BannerInput } from "@/types/catalog.types";
import type { Locale } from "@/types/common.types";
import { uploadScopedImage } from "./uploadScopedImage";

export function HeroSlideForm({
  banner,
  initialPostId,
  defaultSortOrder,
  close,
  saved,
}: {
  banner: Banner | "new";
  initialPostId?: string | null;
  defaultSortOrder: number;
  close: () => void;
  saved: (message: string) => void;
}) {
  const { t: copy, label } = useLocale();
  const current = banner === "new" ? undefined : banner;
  const form = useAuthForm();
  const publishedPosts = useAdminResource(
    () => adminApi.posts({ status: "PUBLISHED", limit: 100 }),
    "hero-published-posts",
  );

  const [title, setTitle] = useState(current?.title ?? "");
  const [description, setDescription] = useState(current?.description ?? "");
  const [imageUrl, setImageUrl] = useState(current?.imageUrl ?? "");
  const [mobileUrl, setMobileUrl] = useState(current?.mobileUrl ?? "");
  const [postId, setPostId] = useState(current?.postId ?? initialPostId ?? "");
  const [linkUrl, setLinkUrl] = useState(current?.postId ? "" : (current?.linkUrl ?? ""));
  const [startsAt, setStartsAt] = useState(isoToLocalDateTimeInput(current?.startsAt));
  const [endsAt, setEndsAt] = useState(isoToLocalDateTimeInput(current?.endsAt));
  const [sortOrder, setSortOrder] = useState(String(defaultSortOrder));
  const [isActive, setIsActive] = useState(current?.isActive ?? true);
  const [translationLocale, setTranslationLocale] = useState<BannerTranslationLocale>("en");
  const [previewLocale, setPreviewLocale] = useState<Locale>("vi");
  const [translations, setTranslations] = useState<
    Record<BannerTranslationLocale, { title: string; description: string }>
  >({
    en: {
      title: current?.translations?.en?.title ?? "",
      description: current?.translations?.en?.description ?? "",
    },
    zh: {
      title: current?.translations?.zh?.title ?? "",
      description: current?.translations?.zh?.description ?? "",
    },
    ko: {
      title: current?.translations?.ko?.title ?? "",
      description: current?.translations?.ko?.description ?? "",
    },
  });
  const [uploading, setUploading] = useState<"desktop" | "mobile" | null>(null);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const autoFilledRef = useRef(false);

  const postsList = publishedPosts.data?.data ?? [];
  const selectedPost = postId ? postsList.find((item) => item.id === postId) : undefined;

  const fillFromPost = (post: AdminShopPost) => {
    const byLocale = new Map(post.translations.map((tr) => [tr.locale, tr]));
    const vi = byLocale.get("vi");
    if (vi?.title) setTitle(vi.title);
    if (vi?.excerpt) setDescription(vi.excerpt);
    if (post.coverImageUrl) setImageUrl(post.coverImageUrl);
    if (post.startsAt) setStartsAt(isoToLocalDateTimeInput(post.startsAt));
    if (post.endsAt) setEndsAt(isoToLocalDateTimeInput(post.endsAt));
    setTranslations({
      en: {
        title: byLocale.get("en")?.title ?? "",
        description: byLocale.get("en")?.excerpt ?? "",
      },
      zh: {
        title: byLocale.get("zh")?.title ?? "",
        description: byLocale.get("zh")?.excerpt ?? "",
      },
      ko: {
        title: byLocale.get("ko")?.title ?? "",
        description: byLocale.get("ko")?.excerpt ?? "",
      },
    });
  };

  useEffect(() => {
    if (!current && initialPostId && selectedPost && !autoFilledRef.current) {
      autoFilledRef.current = true;
      fillFromPost(selectedPost);
    }
  }, [current, initialPostId, selectedPost]);

  const previewCopy = resolveBannerText(
    {
      title: title.trim() || copy("heroTitle"),
      description: description.trim() || null,
      translations: normalizeBannerTranslations(translations),
    },
    previewLocale,
  );

  const updateTranslation = (field: "title" | "description", value: string) => {
    setTranslations((prev) => ({
      ...prev,
      [translationLocale]: { ...prev[translationLocale], [field]: value },
    }));
  };

  const handleUpload = (target: "desktop" | "mobile", file?: File) => {
    if (!file) return;
    setUploading(target);
    void form
      .run(async () => {
        const uploadedUrl = await uploadScopedImage(file, "banner", copy("imageFileOnly"));
        if (target === "desktop") setImageUrl(uploadedUrl);
        else setMobileUrl(uploadedUrl);
      })
      .finally(() => setUploading(null));
  };

  return (
    <form
      className="erp-panel erp-form"
      onSubmit={(e) => {
        e.preventDefault();
        void form.run(async () => {
          const cleanTitle = requireTrimmed(title, "Vui lòng nhập tiêu đề slide.", 255);
          const cleanDesc = description.trim() || null;
          const cleanImage = requireTrimmed(imageUrl, "Vui lòng nhập hoặc tải ảnh desktop.", 2000);
          if (!isValidCloudinaryUrl(cleanImage))
            failValidation("Ảnh desktop phải là URL HTTPS từ res.cloudinary.com.");
          const cleanMobile = mobileUrl.trim() || null;
          if (cleanMobile && !isValidCloudinaryUrl(cleanMobile))
            failValidation("Ảnh mobile phải là URL HTTPS từ res.cloudinary.com.");
          const cleanPostId = postId.trim() || null;
          const cleanLink = cleanPostId ? null : linkUrl.trim() || null;
          if (cleanLink && !isValidLinkUrl(cleanLink))
            failValidation("Đường dẫn nút phải bắt đầu bằng / hoặc https://.");
          const isoStartsAt = localDateTimeInputToIso(startsAt);
          const isoEndsAt = localDateTimeInputToIso(endsAt);
          if (isoStartsAt && isoEndsAt && Date.parse(isoEndsAt) <= Date.parse(isoStartsAt)) {
            failValidation("Thời gian tự gỡ khỏi Hero phải sau thời gian bắt đầu.");
          }
          const parsedOrder = Number(sortOrder);
          if (!Number.isInteger(parsedOrder) || parsedOrder < 0 || parsedOrder > MAX_INT)
            failValidation(`Thứ tự hiển thị phải là số nguyên từ 0 đến ${MAX_INT}.`);
          const payload: BannerInput = {
            title: cleanTitle,
            description: cleanDesc,
            translations: normalizeBannerTranslations(translations),
            imageUrl: cleanImage,
            mobileUrl: cleanMobile,
            linkUrl: cleanLink,
            postId: cleanPostId,
            startsAt: isoStartsAt,
            endsAt: isoEndsAt,
            sortOrder: parsedOrder,
            isActive,
          };
          if (current) await adminApi.updateBanner(current.id, payload);
          else await adminApi.createBanner(payload);
          invalidateStoreConfig();
          saved(copy("heroSlideSaved"));
        });
      }}
    >
      <div className="erp-heading">
        <h4>{current ? copy("editHeroSlide") : copy("newHeroSlide")}</h4>
        <div className="erp-actions">
          {(["vi", "en", "zh", "ko"] as const).map((loc) => (
            <button
              key={loc}
              type="button"
              className={`erp-tab${previewLocale === loc ? " erp-selected" : ""}`}
              aria-pressed={previewLocale === loc}
              onClick={() => setPreviewLocale(loc)}
            >
              {label(loc)}
            </button>
          ))}
        </div>
      </div>

      <div className="erp-hero-preview">
        <div className="erp-hero-preview-copy">
          <p className="erp-eyebrow">{copy("heroPreviewTitle")}</p>
          <h5>{previewCopy.title}</h5>
          {previewCopy.description && <p className="ww-muted">{previewCopy.description}</p>}
          <div className="erp-hero-preview-ctas" aria-hidden="true">
            <span className="erp-cta-pill erp-cta-primary">
              {postId || /^\/tin-tuc(?:\/|$)/.test(linkUrl.trim())
                ? copy("newsReadMore")
                : linkUrl.trim()
                  ? copy("newsExploreNow")
                  : copy("exploreDecks")}{" "}
              ↗
            </span>
          </div>
        </div>
        <div data-theme="dark" className="ww-media-frame erp-hero-preview-media">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src={imageUrl.trim() || "/assets/banners/hero-default.webp"}
            alt={previewCopy.title}
          />
        </div>
      </div>
      <small>{copy("heroPreviewNote")}</small>

      <Input
        label={copy("heroSlideTitle")}
        name="heroTitle"
        value={title}
        onChange={(e) => setTitle(e.target.value)}
        maxLength={255}
        required
      />
      <label>
        {copy("heroSlideDesc")}
        <textarea
          className="ww-input"
          name="heroDescription"
          value={description}
          onChange={(e) => setDescription(e.target.value)}
          maxLength={1000}
        />
      </label>

      <div className="erp-grid">
        <div className="erp-form">
          <Input
            label={copy("heroImageUrl")}
            name="heroImageUrl"
            type="url"
            pattern={CLOUDINARY_URL_PATTERN}
            maxLength={2000}
            placeholder="https://res.cloudinary.com/..."
            value={imageUrl}
            onChange={(e) => setImageUrl(e.target.value)}
            required
          />
          <label>
            {uploading === "desktop" ? copy("uploadingImage") : copy("heroUploadImage")}
            <input
              type="file"
              className="ww-input"
              accept="image/jpeg,image/png,image/webp"
              disabled={form.busy || uploading !== null}
              onChange={(e) => {
                handleUpload("desktop", e.target.files?.[0]);
                e.target.value = "";
              }}
            />
          </label>
        </div>

        <div className="erp-form">
          <Input
            label={copy("heroMobileUrl")}
            name="heroMobileUrl"
            type="url"
            pattern={CLOUDINARY_URL_PATTERN}
            maxLength={2000}
            placeholder="https://res.cloudinary.com/..."
            value={mobileUrl}
            onChange={(e) => setMobileUrl(e.target.value)}
          />
          <label>
            {uploading === "mobile" ? copy("uploadingImage") : copy("heroUploadMobile")}
            <input
              type="file"
              className="ww-input"
              accept="image/jpeg,image/png,image/webp"
              disabled={form.busy || uploading !== null}
              onChange={(e) => {
                handleUpload("mobile", e.target.files?.[0]);
                e.target.value = "";
              }}
            />
          </label>
        </div>
      </div>

      <div className="erp-panel erp-form">
        <label>
          {copy("erpHeroLinkPost")}
          <select
            className="ww-input"
            name="heroPostId"
            value={postId}
            onChange={(e) => {
              const nextId = e.target.value;
              setPostId(nextId);
              if (nextId) setLinkUrl("");
            }}
          >
            <option value="">{copy("erpHeroLinkPostNone")}</option>
            {postsList.map((item) => {
              const viTitle = item.translations.find((tr) => tr.locale === "vi")?.title ?? item.slug;
              return (
                <option key={item.id} value={item.id}>
                  {viTitle} (/tin-tuc/{item.slug})
                </option>
              );
            })}
          </select>
        </label>
        {selectedPost && (
          <div className="erp-actions">
            <Button
              type="button"
              variant="secondary"
              onClick={() => fillFromPost(selectedPost)}
            >
              {copy("erpHeroFillFromPost")}
            </Button>
          </div>
        )}
      </div>

      <div className="erp-grid">
        <div>
          <Input
            label={copy("heroLinkUrl")}
            name="heroLinkUrl"
            maxLength={2000}
            placeholder="/san-pham"
            value={
              postId
                ? `/tin-tuc/${selectedPost?.slug ?? current?.postSlug ?? ""}`
                : linkUrl
            }
            readOnly={Boolean(postId)}
            onChange={(e) => setLinkUrl(e.target.value)}
          />
          {postId && <small className="ww-muted">{copy("erpHeroDerivedLinkHint")}</small>}
        </div>
        <Input
          label={copy("heroSortOrder")}
          name="heroSortOrder"
          type="number"
          min={0}
          max={MAX_INT}
          step={1}
          value={sortOrder}
          onChange={(e) => setSortOrder(e.target.value)}
          required
        />
      </div>

      <div className="erp-grid">
        <Input
          label={copy("erpHeroStartsAt")}
          name="heroStartsAt"
          type="datetime-local"
          value={startsAt}
          onChange={(e) => setStartsAt(e.target.value)}
        />
        <Input
          label={copy("erpHeroEndsAt")}
          name="heroEndsAt"
          type="datetime-local"
          value={endsAt}
          onChange={(e) => setEndsAt(e.target.value)}
        />
      </div>

      <label>
        <span>
          <input
            type="checkbox"
            name="heroIsActive"
            checked={isActive}
            onChange={(e) => setIsActive(e.target.checked)}
          />{" "}
          {copy("heroIsActive")}
        </span>
      </label>

      <div className="erp-panel erp-form">
        <strong>{copy("heroTranslationsTitle")}</strong>
        <div className="erp-actions">
          {BANNER_TRANSLATION_LOCALES.map((loc) => (
            <button
              key={loc}
              type="button"
              className={`erp-tab${translationLocale === loc ? " erp-selected" : ""}`}
              aria-pressed={translationLocale === loc}
              onClick={() => setTranslationLocale(loc)}
            >
              {label(loc)}
            </button>
          ))}
        </div>
        <Input
          label={`${copy("heroSlideTitle")} (${label(translationLocale)})`}
          value={translations[translationLocale].title}
          onChange={(e) => updateTranslation("title", e.target.value)}
          maxLength={255}
        />
        <label>
          {`${copy("heroSlideDesc")} (${label(translationLocale)})`}
          <textarea
            className="ww-input"
            value={translations[translationLocale].description}
            onChange={(e) => updateTranslation("description", e.target.value)}
            maxLength={1000}
          />
        </label>
      </div>

      <ErpState error={form.error} />
      <div className="erp-actions">
        <Button type="submit" state={form.busy ? "loading" : "default"}>
          {copy("heroSaveSlide")}
        </Button>
        <Button variant="secondary" disabled={form.busy} onClick={close}>
          {copy("erp315")}
        </Button>
        {current && !confirmDelete && (
          <Button variant="secondary" disabled={form.busy} onClick={() => setConfirmDelete(true)}>
            {copy("heroDeleteSlide")}
          </Button>
        )}
        {current && confirmDelete && (
          <>
            <Button
              disabled={form.busy}
              onClick={() => {
                void form.run(async () => {
                  await adminApi.deleteBanner(current.id);
                  invalidateStoreConfig();
                  saved(copy("heroSlideDeleted"));
                });
              }}
            >
              {copy("erp202")}
            </Button>
            <Button
              variant="secondary"
              disabled={form.busy}
              onClick={() => setConfirmDelete(false)}
            >
              {copy("erp204")}
            </Button>
          </>
        )}
      </div>
    </form>
  );
}
