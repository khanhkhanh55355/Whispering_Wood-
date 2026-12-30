"use client";
import { useState } from "react";
import { useLocale } from "@/features/account/AppProviders";
import { useResource } from "@/features/catalog/useResource";
import { useAuthForm } from "@/features/account/useAuthForm";
import { adminApi } from "@/lib/api/admin.api";
import { Button } from "@/components/ui/Button";
import { StoreStates } from "@/components/store/StoreStates";
import type { Product, Tag } from "@/types/catalog.types";
export function ProductTagsTab({
  product,
  saved,
}: {
  product: Product;
  saved: () => void | Promise<void>;
}) {
  const { locale, t, errorText } = useLocale();
  const form = useAuthForm();
  const [ids, setIds] = useState(product.tags.map((tag) => tag.id));
  const tags = useResource(async () => {
    const rows: Tag[] = [];
    for (let page = 1; ; page++) {
      const r = await adminApi.list("tags", { page, limit: 100 });
      rows.push(...r.data);
      if (page * 100 >= (r.meta?.total ?? r.data.length)) return rows;
    }
  }, "editor-tags");
  return (
    <section className="erp-form">
      <h3>{t("erpProdTabTags")}</h3>
      <p>{t("originTagHint")}</p>
      <StoreStates
        loading={tags.loading}
        error={tags.error}
        retry={tags.retry}
      />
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
      <Button
        disabled={form.busy || !tags.data}
        onClick={() => {
          void form.run(async () => {
            await adminApi.tags(product.id, ids);
            await saved();
            form.setSuccess(t("saved"));
          });
        }}
      >
        {t("save")}
      </Button>
      {form.error && (
        <p className="ww-error" role="alert">
          {errorText(form.error)}
        </p>
      )}
      {form.success && <p role="status">{form.success}</p>}
    </section>
  );
}
