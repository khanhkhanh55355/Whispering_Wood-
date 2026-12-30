"use client";
import { useState } from "react";
import { useLocale } from "@/features/account/AppProviders";
import { adminApi } from "@/lib/api/admin.api";
import { useAuthForm } from "@/features/staff/useErp";
import { ErpState } from "@/components/admin/ErpUi";
import { Button } from "@/components/ui/Button";
import { Input } from "@/components/ui/Input";
import {
  CLOUDINARY_URL_PATTERN,
  MAX_INT,
  failValidation,
  isValidCloudinaryUrl,
  isValidIsoDate,
  requireTrimmed,
} from "@/lib/validation";
import {
  BANNER_TRANSLATION_LOCALES,
  normalizeBannerTranslations,
  type BannerTranslationLocale,
} from "@/features/catalog/heroBanner";
import {
  extractIsoDatePart,
  formatCertificateDate,
  resolveCertificateText,
} from "@/features/catalog/certificates";
import type { Studio, StudioCertificate, StudioCertificateInput } from "@/types/catalog.types";
import type { Locale } from "@/types/common.types";
import {
  DEFAULT_CERTIFICATE_WATERMARK,
  applyCertificateWatermark,
} from "./certificateWatermark";
import { IMAGE_MIMES, uploadScopedImage } from "./uploadScopedImage";

export function StudioCertificateForm({
  certificate,
  studios,
  defaultSortOrder,
  close,
  saved,
}: {
  certificate: StudioCertificate | "new";
  studios: Studio[];
  defaultSortOrder: number;
  close: () => void;
  saved: (message: string) => void;
}) {
  const { t: copy, label } = useLocale();
  const current = certificate === "new" ? undefined : certificate;
  const form = useAuthForm();

  const [studioId, setStudioId] = useState(current?.studioId ?? "");
  const [partnerName, setPartnerName] = useState(current?.partnerName ?? "");
  const [title, setTitle] = useState(current?.title ?? "");
  const [description, setDescription] = useState(current?.description ?? "");
  const [imageUrl, setImageUrl] = useState(current?.imageUrl ?? "");
  const [issuedDate, setIssuedDate] = useState(extractIsoDatePart(current?.issuedDate));
  const [sortOrder, setSortOrder] = useState(String(defaultSortOrder));
  const [isActive, setIsActive] = useState(current?.isActive ?? true);
  const [autoWatermark, setAutoWatermark] = useState(true);
  const [uploading, setUploading] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);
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

  const previewCopy = resolveCertificateText(
    {
      title: title.trim() || copy("certificatesTitle"),
      description: description.trim() || null,
      translations: normalizeBannerTranslations(translations),
    },
    previewLocale,
  );
  const previewDate = formatCertificateDate(issuedDate || null, previewLocale);

  const updateTranslation = (field: "title" | "description", value: string) => {
    setTranslations((prev) => ({
      ...prev,
      [translationLocale]: { ...prev[translationLocale], [field]: value },
    }));
  };

  const handleStudioSelect = (nextStudioId: string) => {
    setStudioId(nextStudioId);
    if (!nextStudioId) return;
    const found = studios.find((item) => item.id === nextStudioId);
    if (found && !partnerName.trim()) {
      setPartnerName(found.name);
    }
  };

  const handleUpload = (file?: File) => {
    if (!file) return;
    setUploading(true);
    void form
      .run(async () => {
        if (!IMAGE_MIMES.has(file.type as "image/jpeg" | "image/png" | "image/webp")) {
          failValidation(copy("imageFileOnly"));
        }
        const prepared = autoWatermark
          ? await applyCertificateWatermark(file, DEFAULT_CERTIFICATE_WATERMARK)
          : file;
        const uploadedUrl = await uploadScopedImage(
          prepared,
          "certificate",
          copy("imageFileOnly"),
        );
        setImageUrl(uploadedUrl);
      })
      .finally(() => setUploading(false));
  };

  return (
    <form
      className="erp-panel erp-form"
      onSubmit={(e) => {
        e.preventDefault();
        void form.run(async () => {
          const cleanPartner = requireTrimmed(
            partnerName,
            "Vui lòng nhập tên Studio / đối tác.",
            160,
          );
          const cleanTitle = requireTrimmed(title, "Vui lòng nhập tiêu đề chứng nhận.", 255);
          const cleanDesc = description.trim() || null;
          const cleanImage = requireTrimmed(
            imageUrl,
            "Vui lòng tải ảnh hoặc nhập URL ảnh chứng nhận.",
            2000,
          );
          if (!isValidCloudinaryUrl(cleanImage)) {
            failValidation("Ảnh chứng nhận phải là URL HTTPS từ res.cloudinary.com.");
          }
          const cleanDate = issuedDate.trim() || null;
          if (cleanDate && !isValidIsoDate(cleanDate)) {
            failValidation("Ngày cấp không hợp lệ (YYYY-MM-DD).");
          }
          const parsedOrder = Number(sortOrder);
          if (!Number.isInteger(parsedOrder) || parsedOrder < 0 || parsedOrder > MAX_INT) {
            failValidation(`Thứ tự hiển thị phải là số nguyên từ 0 đến ${MAX_INT}.`);
          }
          const payload: StudioCertificateInput = {
            studioId: studioId || null,
            partnerName: cleanPartner,
            title: cleanTitle,
            description: cleanDesc,
            translations: normalizeBannerTranslations(translations),
            imageUrl: cleanImage,
            issuedDate: cleanDate,
            sortOrder: parsedOrder,
            isActive,
          };
          if (current) await adminApi.updateCertificate(current.id, payload);
          else await adminApi.createCertificate(payload);
          saved(copy("erpCertSaved"));
        });
      }}
    >
      <div className="erp-heading">
        <h4>{current ? copy("erpCertEdit") : copy("erpCertNew")}</h4>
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

      <div className="erp-cert-preview">
        <div data-theme="dark" className="ww-media-frame erp-cert-preview-media">
          {imageUrl.trim() ? (
            /* eslint-disable-next-line @next/next/no-img-element */
            <img src={imageUrl.trim()} alt={previewCopy.title} />
          ) : (
            <span className="ww-muted">{copy("erpCertPreviewTitle")}</span>
          )}
        </div>
        <div className="erp-hero-preview-copy">
          <p className="erp-eyebrow">{partnerName.trim() || copy("certificatesEyebrow")}</p>
          <h5>{previewCopy.title}</h5>
          {previewCopy.description && <p className="ww-muted">{previewCopy.description}</p>}
          {previewDate && (
            <small className="tabular-nums">
              {copy("certificateIssuedLabel")}: {previewDate}
            </small>
          )}
        </div>
      </div>

      <div className="erp-grid">
        <label>
          {copy("erpCertStudioLink")}
          <select
            className="ww-input"
            name="certStudioId"
            value={studioId}
            onChange={(e) => handleStudioSelect(e.target.value)}
          >
            <option value="">{copy("erpCertStudioNone")}</option>
            {studios
              .filter((s) => s.slug !== "other")
              .map((studio) => (
                <option key={studio.id} value={studio.id}>
                  {studio.name}
                  {studio.isActive ? "" : ` (${copy("studioArchived")})`}
                </option>
              ))}
          </select>
        </label>
        <Input
          label={copy("erpCertPartnerName")}
          name="certPartnerName"
          value={partnerName}
          onChange={(e) => setPartnerName(e.target.value)}
          maxLength={160}
          required
        />
      </div>

      <Input
        label={copy("erpCertTitle")}
        name="certTitle"
        value={title}
        onChange={(e) => setTitle(e.target.value)}
        maxLength={255}
        required
      />
      <label>
        {copy("erpCertDesc")}
        <textarea
          className="ww-input"
          name="certDescription"
          value={description}
          onChange={(e) => setDescription(e.target.value)}
          maxLength={1000}
        />
      </label>

      <div className="erp-panel erp-form erp-watermark-box">
        <Input
          label={copy("erpCertImageUrl")}
          name="certImageUrl"
          type="url"
          pattern={CLOUDINARY_URL_PATTERN}
          maxLength={2000}
          placeholder="https://res.cloudinary.com/..."
          value={imageUrl}
          onChange={(e) => setImageUrl(e.target.value)}
          required
        />
        <label className="ww-check">
          <input
            type="checkbox"
            name="certAutoWatermark"
            checked={autoWatermark}
            onChange={(e) => setAutoWatermark(e.target.checked)}
          />
          <span>{copy("erpCertWatermarkToggle")}</span>
        </label>
        <small className="ww-muted">{copy("erpCertWatermarkHint")}</small>
        <label>
          {uploading ? copy("erpCertWatermarking") : copy("erpCertUploadImage")}
          <input
            type="file"
            className="ww-input"
            accept="image/jpeg,image/png,image/webp"
            disabled={form.busy || uploading}
            onChange={(e) => {
              handleUpload(e.target.files?.[0]);
              e.target.value = "";
            }}
          />
        </label>
      </div>

      <div className="erp-grid">
        <Input
          label={copy("erpCertIssuedDate")}
          name="certIssuedDate"
          type="date"
          value={issuedDate}
          onChange={(e) => setIssuedDate(e.target.value)}
        />
        <Input
          label={copy("displayOrder")}
          name="certSortOrder"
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
            name="certIsActive"
            checked={isActive}
            onChange={(e) => setIsActive(e.target.checked)}
          />{" "}
          {copy("erpCertIsActive")}
        </span>
      </label>

      <div className="erp-panel erp-form">
        <strong>{copy("erpCertTranslations")}</strong>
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
          label={`${copy("erpCertTitle")} (${label(translationLocale)})`}
          value={translations[translationLocale].title}
          onChange={(e) => updateTranslation("title", e.target.value)}
          maxLength={255}
        />
        <label>
          {`${copy("erpCertDesc")} (${label(translationLocale)})`}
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
          {copy("erpCertSave")}
        </Button>
        <Button variant="secondary" disabled={form.busy} onClick={close}>
          {copy("erp315")}
        </Button>
        {current && !confirmDelete && (
          <Button variant="secondary" disabled={form.busy} onClick={() => setConfirmDelete(true)}>
            {copy("erpCertDelete")}
          </Button>
        )}
        {current && confirmDelete && (
          <>
            <Button
              disabled={form.busy}
              onClick={() => {
                void form.run(async () => {
                  await adminApi.deleteCertificate(current.id);
                  saved(copy("erpCertDeleted"));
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
