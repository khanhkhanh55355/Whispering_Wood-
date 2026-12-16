"use client";
import { useState } from "react";
import { Sun } from "lucide-react";
import { useLocale } from "@/features/account/AppProviders";
import { adminApi } from "@/lib/api/admin.api";
import { useAdminResource } from "../useAdmin";
import { useAuthForm } from "@/features/staff/useErp";
import { ErpState } from "@/components/admin/ErpUi";
import { Button } from "@/components/ui/Button";
import { Input } from "@/components/ui/Input";
import { emitToast } from "@/lib/toast";
import { CLOUDINARY_URL_PATTERN, failValidation, isValidCloudinaryUrl } from "@/lib/validation";
import type { Category } from "@/types/catalog.types";
import { ARCHWAY_ITEMS } from "./uploadScopedImage";
import { uploadScopedImage } from "./uploadScopedImage";

export function CategoryArchwaysEditor() {
  const { t: copy } = useLocale();
  const categories = useAdminResource(
    () => adminApi.list("categories", { limit: 100 }),
    "archway-categories",
  );

  const byCode = new Map((categories.data?.data ?? []).map((cat) => [cat.code, cat]));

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

export function ArchwayCard({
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
            <img className="erp-archway-photo" src={previewUrl} alt={copy(category.code)} />
            <span className="erp-archway-scrim" aria-hidden="true">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img className="erp-archway-blur-img" src={previewUrl} alt="" />
            </span>
          </>
        ) : (
          <>
            <Icon className="erp-archway-icon" size={56} strokeWidth={0.85} aria-hidden="true" />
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
