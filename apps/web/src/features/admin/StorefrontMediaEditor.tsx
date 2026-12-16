"use client";
import { useState } from "react";
import { Moon, Sparkles, Star, Sun } from "lucide-react";
import { useLocale } from "@/features/account/AppProviders";
import { adminApi } from "@/lib/api/admin.api";
import { AppError, uploadSignedMedia } from "@/lib/api/client";
import { useAdminResource } from "./useAdmin";
import { useAuthForm } from "@/features/staff/useErp";
import { ErpState, StatusBadge } from "@/components/admin/ErpUi";
import { Button } from "@/components/ui/Button";
import { Input } from "@/components/ui/Input";
import { emitToast } from "@/lib/toast";
import { CLOUDINARY_URL_PATTERN, MAX_INT, failValidation, isValidCloudinaryUrl, isValidLinkUrl, requireTrimmed } from "@/lib/validation";
import {
  BANNER_TRANSLATION_LOCALES,
  normalizeBannerTranslations,
  resolveBannerText,
  type BannerTranslationLocale,
} from "@/features/catalog/heroBanner";
import type { Banner, BannerInput, Category } from "@/types/catalog.types";
import type { Locale } from "@/types/common.types";
import type { AdminMediaScope, AdminMediaSignRequest } from "@/types/support.types";

const ARCHWAY_ITEMS = [
  { code: "TAROT", Icon: Sun },
  { code: "ORACLE", Icon: Moon },
  { code: "LENORMAND", Icon: Star },
  { code: "OTHER", Icon: Sparkles },
] as const;

const IMAGE_MIMES = new Set<AdminMediaSignRequest["mimeType"]>([
  "image/jpeg",
  "image/png",
  "image/webp",
]);

async function uploadScopedImage(
  file: File,
  scope: AdminMediaScope,
  invalidFileMessage: string,
) {
  if (!IMAGE_MIMES.has(file.type as AdminMediaSignRequest["mimeType"])) {
    throw new AppError("INVALID_FILE", invalidFileMessage);
  }
  const signature = (
    await adminApi.signMedia({
      mimeType: file.type as AdminMediaSignRequest["mimeType"],
      sizeBytes: file.size,
      scope,
    })
  ).data;
  return uploadSignedMedia(signature, file);
}

export function StorefrontMediaEditor() {
  const { t: copy } = useLocale();
  return (
    <section className="erp-form" aria-labelledby="erp-storefront-media-heading">
      <div className="erp-heading">
        <h2 id="erp-storefront-media-heading" className="text-2xl">
          {copy("heroMediaTitle")}
        </h2>
      </div>
      <HeroSlidesEditor />
      <CategoryArchwaysEditor />
    </section>
  );
}

function HeroSlidesEditor() {
  const { t: copy } = useLocale();
  const banners = useAdminResource(
    () => adminApi.list("banners", { limit: 100 }),
    "banners",
  );
  const [selected, setSelected] = useState<Banner | "new" | null>(null);
  const quickForm = useAuthForm();

  const list = banners.data?.data ?? [];

  return (
    <div className="erp-panel erp-form">
      <div className="erp-heading">
        <div>
          <h3>{copy("heroSlidesTitle")}</h3>
          <p className="ww-muted">{copy("heroSlidesHint")}</p>
        </div>
        <Button onClick={() => setSelected("new")}>{copy("addHeroSlide")}</Button>
      </div>
      <ErpState {...banners} />
      <ErpState error={quickForm.error} />
      {quickForm.success && <p role="status">{quickForm.success}</p>}
      {banners.data && (
        <div className="erp-table-wrap">
          <table className="erp-table">
            <thead>
              <tr>
                <th>{copy("heroSortOrder")}</th>
                <th>{copy("heroSlideTitle")}</th>
                <th>{copy("erp74")}</th>
                <th>{copy("erp75")}</th>
              </tr>
            </thead>
            <tbody>
              {list.map((banner) => (
                <tr key={banner.id}>
                  <td>{banner.sortOrder}</td>
                  <td>
                    <div className="erp-banner-cell">
                      <div
                        data-theme="dark"
                        className="ww-media-frame erp-banner-thumb"
                      >
                        {/* eslint-disable-next-line @next/next/no-img-element */}
                        <img src={banner.imageUrl} alt={banner.title} />
                      </div>
                      <div>
                        <strong>{banner.title}</strong>
                        {banner.description && (
                          <p className="ww-muted">{banner.description}</p>
                        )}
                      </div>
                    </div>
                  </td>
                  <td>
                    <StatusBadge tone={banner.isActive ? "celestial" : "rose"}>
                      {banner.isActive ? copy("erp238") : copy("erp239")}
                    </StatusBadge>
                  </td>
                  <td>
                    <div className="erp-actions">
                      <Button
                        variant="secondary"
                        onClick={() => setSelected(banner)}
                      >
                        {copy("erp187")}
                      </Button>
                      <Button
                        variant="secondary"
                        disabled={quickForm.busy}
                        onClick={() => {
                          void quickForm.run(async () => {
                            await adminApi.updateBanner(banner.id, {
                              isActive: !banner.isActive,
                            });
                            banners.retry();
                            quickForm.setSuccess(copy("heroSlideSaved"));
                            emitToast({ message: copy("heroSlideSaved"), tone: "celestial" });
                          });
                        }}
                      >
                        {banner.isActive ? copy("erp239") : copy("erp238")}
                      </Button>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
          {!list.length && <p className="erp-panel">{copy("noHeroSlides")}</p>}
        </div>
      )}
      {selected && (
        <HeroSlideForm
          key={selected === "new" ? "new" : selected.id}
          banner={selected}
          defaultSortOrder={
            selected === "new"
              ? list.length
                ? Math.max(...list.map((b) => b.sortOrder)) + 1
                : 0
              : selected.sortOrder
          }
          close={() => setSelected(null)}
          saved={(message) => {
            setSelected(null);
            banners.retry();
            quickForm.setSuccess(message);
            emitToast({ message, tone: "celestial" });
          }}
        />
      )}
    </div>
  );
}

function HeroSlideForm({
  banner,
  defaultSortOrder,
  close,
  saved,
}: {
  banner: Banner | "new";
  defaultSortOrder: number;
  close: () => void;
  saved: (message: string) => void;
}) {
  const { t: copy, label } = useLocale();
  const current = banner === "new" ? undefined : banner;
  const form = useAuthForm();

  const [title, setTitle] = useState(current?.title ?? "");
  const [description, setDescription] = useState(current?.description ?? "");
  const [imageUrl, setImageUrl] = useState(current?.imageUrl ?? "");
  const [mobileUrl, setMobileUrl] = useState(current?.mobileUrl ?? "");
  const [linkUrl, setLinkUrl] = useState(current?.linkUrl ?? "");
  const [sortOrder, setSortOrder] = useState(String(defaultSortOrder));
  const [isActive, setIsActive] = useState(current?.isActive ?? true);
  const [translationLocale, setTranslationLocale] =
    useState<BannerTranslationLocale>("en");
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

  const previewCopy = resolveBannerText(
    {
      title: title.trim() || copy("heroTitle"),
      description: description.trim() || null,
      translations: normalizeBannerTranslations(translations),
    },
    previewLocale,
  );

  const updateTranslation = (
    field: "title" | "description",
    value: string,
  ) => {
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
        const uploadedUrl = await uploadScopedImage(
          file,
          "banner",
          copy("imageFileOnly"),
        );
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
          if (!isValidCloudinaryUrl(cleanImage)) failValidation("Ảnh desktop phải là URL HTTPS từ res.cloudinary.com.");
          const cleanMobile = mobileUrl.trim() || null;
          if (cleanMobile && !isValidCloudinaryUrl(cleanMobile)) failValidation("Ảnh mobile phải là URL HTTPS từ res.cloudinary.com.");
          const cleanLink = linkUrl.trim() || null;
          if (cleanLink && !isValidLinkUrl(cleanLink)) failValidation("Đường dẫn nút phải bắt đầu bằng / hoặc https://.");
          const parsedOrder = Number(sortOrder);
          if (!Number.isInteger(parsedOrder) || parsedOrder < 0 || parsedOrder > MAX_INT) failValidation(`Thứ tự hiển thị phải là số nguyên từ 0 đến ${MAX_INT}.`);
          const payload: BannerInput = {
            title: cleanTitle,
            description: cleanDesc,
            translations: normalizeBannerTranslations(translations),
            imageUrl: cleanImage,
            mobileUrl: cleanMobile,
            linkUrl: cleanLink,
            sortOrder: parsedOrder,
            isActive,
          };
          if (current) await adminApi.updateBanner(current.id, payload);
          else await adminApi.createBanner(payload);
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
          {previewCopy.description && (
            <p className="ww-muted">{previewCopy.description}</p>
          )}
          <div className="erp-hero-preview-ctas" aria-hidden="true">
            <span className="erp-cta-pill erp-cta-primary">
              {copy("exploreDecks")} ↗
            </span>
            <span className="erp-cta-pill">{copy("lookup")}</span>
          </div>
        </div>
        <div
          data-theme="dark"
          className="ww-media-frame erp-hero-preview-media"
        >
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
            {uploading === "desktop"
              ? copy("uploadingImage")
              : copy("heroUploadImage")}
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
            {uploading === "mobile"
              ? copy("uploadingImage")
              : copy("heroUploadMobile")}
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

      <div className="erp-grid">
        <Input
          label={copy("heroLinkUrl")}
          name="heroLinkUrl"
          maxLength={2000}
          placeholder="/san-pham"
          value={linkUrl}
          onChange={(e) => setLinkUrl(e.target.value)}
        />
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
          <Button
            variant="secondary"
            disabled={form.busy}
            onClick={() => setConfirmDelete(true)}
          >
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

function CategoryArchwaysEditor() {
  const { t: copy } = useLocale();
  const categories = useAdminResource(
    () => adminApi.list("categories", { limit: 100 }),
    "archway-categories",
  );

  const byCode = new Map(
    (categories.data?.data ?? []).map((cat) => [cat.code, cat]),
  );

  return (
    <div className="erp-panel erp-form">
      <div>
        <h3>{copy("archwaysTitle")}</h3>
        <p className="ww-muted">{copy("archwaysHint")}</p>
      </div>
      <ErpState {...categories} />
      {categories.data && (
        <div className="erp-archway-grid">
          {ARCHWAY_ITEMS.map(({ code, Icon }) => {
            const category = byCode.get(code);
            if (!category) return null;
            return (
              <ArchwayCard
                key={`${category.id}:${category.imageUrl ?? ""}`}
                category={category}
                Icon={Icon}
                saved={() => categories.retry()}
              />
            );
          })}
        </div>
      )}
    </div>
  );
}

function ArchwayCard({
  category,
  Icon,
  saved,
}: {
  category: Category;
  Icon: typeof Sun;
  saved: () => void;
}) {
  const { t: copy } = useLocale();
  const form = useAuthForm();
  const [imageUrl, setImageUrl] = useState(category.imageUrl ?? "");
  const [uploading, setUploading] = useState(false);

  const customUrl = imageUrl.trim();
  const defaultPreviewUrl =
    category.code === "TAROT"
      ? "/assets/categories/tarot-portal-top.webp"
      : category.code === "OTHER"
        ? "/assets/categories/other-portal-top.webp"
        : "";
  const previewUrl = customUrl || defaultPreviewUrl;

  return (
    <article className="erp-panel erp-form erp-archway-card">
      <div
        data-theme="dark"
        data-has-image={previewUrl ? "true" : "false"}
        className="ww-media-frame erp-archway-preview"
      >
        {previewUrl ? (
          <>
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              className="erp-archway-photo"
              src={previewUrl}
              alt={copy(category.code)}
            />
            <span className="erp-archway-scrim" aria-hidden="true">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img className="erp-archway-blur-img" src={previewUrl} alt="" />
            </span>
          </>
        ) : (
          <>
            <Icon
              className="erp-archway-icon"
              size={56}
              strokeWidth={0.85}
              aria-hidden="true"
            />
            <span className="erp-archway-lower-tint" aria-hidden="true" />
          </>
        )}
        <svg
          className="erp-archway-divider"
          viewBox="0 0 100 100"
          preserveAspectRatio="none"
          aria-hidden="true"
        >
          <line x1="0" y1="86" x2="100" y2="54" vectorEffect="non-scaling-stroke" />
        </svg>
        <div className="erp-archway-caption">
          <strong>{copy(category.code)}</strong>
          <span aria-hidden="true">↗</span>
        </div>
      </div>

      <Input
        label={copy("archwayImageUrl")}
        type="url"
        pattern={CLOUDINARY_URL_PATTERN}
        maxLength={2000}
        placeholder="https://res.cloudinary.com/..."
        value={imageUrl}
        onChange={(e) => setImageUrl(e.target.value)}
      />

      <label>
        {uploading ? copy("uploadingImage") : copy("heroUploadImage")}
        <input
          type="file"
          className="ww-input"
          accept="image/jpeg,image/png,image/webp"
          disabled={form.busy || uploading}
          onChange={(e) => {
            const file = e.target.files?.[0];
            if (!file) return;
            setUploading(true);
            void form
              .run(async () => {
                const uploadedUrl = await uploadScopedImage(
                  file,
                  "category",
                  copy("imageFileOnly"),
                );
                setImageUrl(uploadedUrl);
              })
              .finally(() => setUploading(false));
            e.target.value = "";
          }}
        />
      </label>

      <ErpState error={form.error} />
      {form.success && <p role="status">{form.success}</p>}

      <div className="erp-actions">
        <Button
          state={form.busy ? "loading" : "default"}
          onClick={() => {
            void form.run(async () => {
              const cleanUrl = imageUrl.trim() || null;
              if (cleanUrl && !isValidCloudinaryUrl(cleanUrl)) {
                failValidation("Ảnh danh mục phải là URL HTTPS từ res.cloudinary.com.");
              }
              await adminApi.updateCategory(category.id, {
                imageUrl: cleanUrl,
              });
              saved();
              form.setSuccess(copy("archwaySaved"));
              emitToast({ message: copy("archwaySaved"), tone: "celestial" });
            });
          }}
        >
          {copy("archwaySave")}
        </Button>
        <Button
          variant="secondary"
          disabled={form.busy || (!category.imageUrl && !customUrl)}
          onClick={() => {
            void form.run(async () => {
              await adminApi.updateCategory(category.id, { imageUrl: null });
              setImageUrl("");
              saved();
              form.setSuccess(copy("archwayCleared"));
              emitToast({ message: copy("archwayCleared"), tone: "celestial" });
            });
          }}
        >
          {copy("archwayClear")}
        </Button>
      </div>
    </article>
  );
}
