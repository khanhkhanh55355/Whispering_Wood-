"use client";
import { useState } from "react";
import { useLocale } from "@/features/account/AppProviders";
import { useResource } from "@/features/catalog/useResource";
import { invalidateStoreConfig } from "@/features/catalog/useStoreConfig";
import { useAuthForm } from "@/features/account/useAuthForm";
import { adminApi } from "@/lib/api/admin.api";
import { Button } from "@/components/ui/Button";
import { Input } from "@/components/ui/Input";
import { StoreStates } from "@/components/store/StoreStates";
import { SLUG_PATTERN } from "@/lib/validation";
import { useAutoSlug } from "./useAdmin";
import type { Studio } from "@/types/catalog.types";

export async function allStudios() {
  const rows: Studio[] = [];
  for (let page = 1; ; page++) {
    const result = await adminApi.list("studios", { page, limit: 100 });
    rows.push(...result.data);
    if (page * 100 >= (result.meta?.total ?? result.data.length)) return rows;
  }
}
export function StudiosPanel() {
  const { t, errorText } = useLocale();
  const form = useAuthForm();
  const [editing, setEditing] = useState<Studio | null>(null);
  const [revision, setRevision] = useState(0);
  const autoSlug = useAutoSlug(editing?.slug ?? "", editing?.id ?? `new:${revision}`);
  const list = useResource(allStudios, `studios:${revision}`);
  return (
    <section className="erp-panel erp-form">
      <h2>{t("studio")}</h2>
      <p>{t("studioArchiveHint")}</p>
      <StoreStates
        loading={list.loading}
        error={list.error}
        retry={list.retry}
      />
      <div className="erp-actions">
        {list.data?.map((s) => (
          <Button variant="secondary" key={s.id} onClick={() => setEditing(s)}>
            {s.name} · {s.isActive ? t("studioActive") : t("studioArchived")}
          </Button>
        ))}
      </div>
      <form
        key={editing?.id ?? `new:${revision}`}
        className="erp-form"
        onSubmit={(event) => {
          event.preventDefault();
          const data = new FormData(event.currentTarget);
          void form.run(async () => {
            const body = {
              name: String(data.get("name")).trim(),
              slug: String(data.get("slug")).trim(),
              sortOrder: Number(data.get("sortOrder")),
              isActive: data.has("isActive"),
            };
            if (editing) await adminApi.updateStudio(editing.id, body);
            else await adminApi.createStudio(body);
            setEditing(null);
            setRevision((n) => n + 1);
            invalidateStoreConfig();
            form.setSuccess(t("saved"));
          });
        }}
      >
        <Input
          name="name"
          label={t("studioName")}
          required
          maxLength={120}
          defaultValue={editing?.name ?? ""}
          onChange={(event) => autoSlug.syncFromSource(event.target.value)}
        />
        <Input
          name="slug"
          label={t("urlName")}
          readOnly={editing?.slug === "other"}
          value={autoSlug.slug}
          onChange={(event) => autoSlug.onSlugChange(event.target.value)}
          placeholder="woh-studio"
          hint={editing?.slug === "other" ? undefined : t("urlNameHint")}
          required
          pattern={SLUG_PATTERN}
          maxLength={200}
        />
        <Input
          name="sortOrder"
          label={t("displayOrder")}
          type="number"
          min={0}
          max={2147483647}
          step={1}
          defaultValue={editing?.sortOrder ?? 0}
        />
        <label className="ww-check">
          <input
            type="checkbox"
            name="isActive"
            onClick={(event) => {
              if (editing?.slug === "other") event.preventDefault();
            }}
            defaultChecked={editing?.isActive ?? true}
          />
          {t("studioActive")}
        </label>
        <div className="erp-actions">
          <Button type="submit" disabled={form.busy}>
            {t("save")}
          </Button>
          {editing && (
            <Button variant="secondary" onClick={() => setEditing(null)}>
              {t("close")}
            </Button>
          )}
        </div>
      </form>
      {form.error && (
        <p className="ww-error" role="alert">
          {errorText(form.error)}
        </p>
      )}
      {form.success && <p role="status">{form.success}</p>}
    </section>
  );
}
