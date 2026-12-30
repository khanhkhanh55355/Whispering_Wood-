"use client";
import { useState } from "react";
import { useLocale } from "@/features/account/AppProviders";
import { useResource } from "@/features/catalog/useResource";
import { useAuthForm } from "@/features/account/useAuthForm";
import { adminApi } from "@/lib/api/admin.api";
import { Button } from "@/components/ui/Button";
import { Input } from "@/components/ui/Input";
import { StoreStates } from "@/components/store/StoreStates";
import { emitToast } from "@/lib/toast";
import {
  SLUG_PATTERN,
  failValidation,
  isValidSlug,
  optionalTrimmed,
  requireTrimmed,
} from "@/lib/validation";
import { useAutoSlug } from "../useAdmin";
import { allTags } from "../TagsPanel";
import type { Product } from "@/types/catalog.types";

export function ProductTagsTab({
  product,
  saved,
}: {
  product: Product;
  saved: () => void | Promise<void>;
}) {
  const { locale, t, errorText } = useLocale();
  const form = useAuthForm();
  const quickForm = useAuthForm();
  const [ids, setIds] = useState(product.tags.map((tag) => tag.id));
  const [revision, setRevision] = useState(0);
  const autoSlug = useAutoSlug("", `quick-tag:${revision}`);
  const tags = useResource(allTags, `editor-tags:${revision}`);
  return (
    <section className="erp-form">
      <h3>{t("erpProdTabTags")}</h3>
      <p className="ww-muted">{t("originTagHint")}</p>
      <StoreStates
        loading={tags.loading}
        error={tags.error}
        retry={tags.retry}
      />
      {tags.data && !tags.data.length && (
        <p className="ww-muted">{t("erpTagsEmpty")}</p>
      )}
      <div className="erp-actions">
        {tags.data?.map((tag) => (
          <label className="ww-check" key={tag.id}>
            <input
              type="checkbox"
              checked={ids.includes(tag.id)}
              disabled={!ids.includes(tag.id) && ids.length >= 10}
              onChange={(event) =>
                setIds((previous) =>
                  event.target.checked
                    ? [...previous, tag.id]
                    : previous.filter((id) => id !== tag.id),
                )
              }
            />
            {(locale === "en"
              ? tag.nameEn
              : locale === "zh"
                ? tag.nameZh
                : locale === "ko"
                  ? tag.nameKo
                  : tag.nameVi) || tag.nameVi}
          </label>
        ))}
      </div>
      <div className="erp-actions">
        <Button
          disabled={form.busy || !tags.data}
          state={form.busy ? "loading" : "default"}
          onClick={() => {
            void form.run(async () => {
              await adminApi.tags(product.id, ids);
              await saved();
              form.setSuccess(t("saved"));
              emitToast({ message: t("saved"), tone: "celestial" });
            });
          }}
        >
          {t("save")}
        </Button>
      </div>
      {form.error && (
        <p className="ww-error" role="alert">
          {errorText(form.error)}
        </p>
      )}
      {form.success && <p role="status">{form.success}</p>}

      <form
        key={`quick-tag:${revision}`}
        className="erp-section-group"
        onSubmit={(event) => {
          event.preventDefault();
          const data = new FormData(event.currentTarget);
          void quickForm.run(async () => {
            const nameVi = requireTrimmed(
              data.get("nameVi"),
              "Vui lòng nhập tên tiếng Việt.",
              255,
            );
            const slug = requireTrimmed(
              data.get("slug"),
              "Vui lòng nhập đường dẫn (slug).",
              200,
            );
            if (!isValidSlug(slug)) {
              failValidation("Slug chỉ gồm chữ thường a-z, số 0-9 và dấu gạch ngang.");
            }
            const nameEn = optionalTrimmed(data.get("nameEn"));
            if (nameEn && nameEn.length > 255) {
              failValidation("Tên tiếng Anh tối đa 255 ký tự.");
            }
            const created = (await adminApi.createTag({ slug, nameVi, nameEn })).data;
            setIds((prev) =>
              prev.includes(created.id) || prev.length >= 10
                ? prev
                : [...prev, created.id],
            );
            setRevision((n) => n + 1);
            quickForm.setSuccess(t("erpTagSavedToast"));
            emitToast({ message: t("erpTagSavedToast"), tone: "celestial" });
          });
        }}
      >
        <h4 className="erp-section-title">{t("erpTagQuickAdd")}</h4>
        {quickForm.error && (
          <p className="ww-error" role="alert">
            {errorText(quickForm.error)}
          </p>
        )}
        <div className="erp-grid">
          <Input
            name="nameVi"
            label={t("erp119")}
            required
            maxLength={255}
            onChange={(event) => {
              const nameEn =
                (
                  event.currentTarget.form?.elements.namedItem(
                    "nameEn",
                  ) as HTMLInputElement | null
                )?.value ?? "";
              autoSlug.syncFromSource(event.target.value, nameEn);
            }}
          />
          <Input
            name="nameEn"
            label={t("erp120")}
            maxLength={255}
            onChange={(event) => {
              const nameVi =
                (
                  event.currentTarget.form?.elements.namedItem(
                    "nameVi",
                  ) as HTMLInputElement | null
                )?.value ?? "";
              autoSlug.syncFromSource(nameVi, event.target.value);
            }}
          />
        </div>
        <Input
          name="slug"
          label={t("urlName")}
          value={autoSlug.slug}
          onChange={(event) => autoSlug.onSlugChange(event.target.value)}
          placeholder="viet-nam"
          hint={t("urlNameHint")}
          pattern={SLUG_PATTERN}
          maxLength={200}
          required
        />
        <div className="erp-actions">
          <Button
            type="submit"
            variant="secondary"
            state={quickForm.busy ? "loading" : "default"}
          >
            {t("erpTagCreateAndSelect")}
          </Button>
        </div>
      </form>
    </section>
  );
}
