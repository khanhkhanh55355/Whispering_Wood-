"use client";
import { useState } from "react";
import { useLocale } from "@/features/account/AppProviders";
import { useResource } from "@/features/catalog/useResource";
import { useAuthForm } from "@/features/staff/useErp";
import { adminApi } from "@/lib/api/admin.api";
import { Button } from "@/components/ui/Button";
import { Input } from "@/components/ui/Input";
import { ErpState } from "@/components/admin/ErpUi";
import { emitToast } from "@/lib/toast";
import {
  SLUG_PATTERN,
  failValidation,
  isValidSlug,
  requireTrimmed,
} from "@/lib/validation";
import { useAutoSlug } from "./useAdmin";
import type { Tag, TagInput } from "@/types/catalog.types";

export async function allTags(): Promise<Tag[]> {
  const rows: Tag[] = [];
  for (let page = 1; ; page++) {
    const result = await adminApi.list("tags", { page, limit: 100 });
    rows.push(...result.data);
    if (page * 100 >= (result.meta?.total ?? result.data.length)) return rows;
  }
}

export function TagsPanel() {
  const { t } = useLocale();
  const form = useAuthForm();
  const [editing, setEditing] = useState<Tag | null>(null);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [revision, setRevision] = useState(0);
  const autoSlug = useAutoSlug(editing?.slug ?? "", editing?.id ?? `new:${revision}`);
  const list = useResource(allTags, `admin-tags:${revision}`);

  const resetForm = () => {
    setEditing(null);
    setConfirmDelete(false);
    setRevision((n) => n + 1);
  };

  return (
    <section className="erp-form">
      <div className="erp-heading">
        <div>
          <h2 className="text-2xl">{t("erpTagsTitle")}</h2>
          <p className="ww-muted">{t("erpTagsHint")}</p>
        </div>
        {editing && (
          <Button
            type="button"
            variant="secondary"
            onClick={() => {
              setEditing(null);
              setConfirmDelete(false);
            }}
          >
            {t("erpTagNew")}
          </Button>
        )}
      </div>

      <ErpState loading={list.loading} error={list.error} retry={list.retry} />

      {list.data && (
        <div className="erp-table-wrap">
          <table className="erp-table">
            <thead>
              <tr>
                <th>{t("erpTagName")}</th>
                <th>{t("urlName")}</th>
                <th>{t("erp75")}</th>
              </tr>
            </thead>
            <tbody>
              {list.data.map((tag) => (
                <tr key={tag.id}>
                  <td>{tag.nameVi}</td>
                  <td>{tag.slug}</td>
                  <td>
                    <Button
                      type="button"
                      variant="secondary"
                      onClick={() => {
                        setEditing(tag);
                        setConfirmDelete(false);
                      }}
                    >
                      {t("erp187")}
                    </Button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
          {!list.data.length && <p className="erp-panel">{t("erpTagsEmpty")}</p>}
        </div>
      )}

      <form
        key={editing?.id ?? `new:${revision}`}
        className="erp-panel erp-form"
        onSubmit={(event) => {
          event.preventDefault();
          const data = new FormData(event.currentTarget);
          void form.run(async () => {
            const nameVi = requireTrimmed(
              data.get("nameVi"),
              "Vui lòng nhập tên chủ đề.",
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
            const body: TagInput = {
              slug,
              nameVi,
              nameEn: null,
              nameZh: null,
              nameKo: null,
            };
            if (editing) await adminApi.updateTag(editing.id, body);
            else await adminApi.createTag(body);
            emitToast({ message: t("erpTagSavedToast"), tone: "celestial" });
            form.setSuccess(t("erpTagSavedToast"));
            resetForm();
          });
        }}
      >
        <h3>{editing ? t("erpTagEdit") : t("erpTagNew")}</h3>
        <ErpState error={form.error} />
        <div className="erp-grid">
          <Input
            name="nameVi"
            label={t("erpTagName")}
            required
            maxLength={255}
            defaultValue={editing?.nameVi ?? ""}
            onChange={(event) => autoSlug.syncFromSource(event.target.value)}
          />
          <Input
            name="slug"
            label={t("urlName")}
            value={autoSlug.slug}
            onChange={(event) => autoSlug.onSlugChange(event.target.value)}
            placeholder="tarot-co-dien"
            hint={t("urlNameHint")}
            pattern={SLUG_PATTERN}
            maxLength={200}
            required
          />
        </div>
        <div className="erp-actions">
          <Button type="submit" state={form.busy ? "loading" : "default"}>
            {t("save")}
          </Button>
          {editing && (
            <>
              <Button
                type="button"
                variant="secondary"
                disabled={form.busy}
                onClick={() => {
                  setEditing(null);
                  setConfirmDelete(false);
                }}
              >
                {t("close")}
              </Button>
              {!confirmDelete ? (
                <Button
                  type="button"
                  variant="secondary"
                  disabled={form.busy}
                  onClick={() => setConfirmDelete(true)}
                >
                  {t("erpTagDelete")}
                </Button>
              ) : (
                <Button
                  type="button"
                  disabled={form.busy}
                  onClick={() => {
                    void form.run(async () => {
                      await adminApi.deleteTag(editing.id);
                      emitToast({ message: t("erpTagDeletedToast"), tone: "celestial" });
                      form.setSuccess(t("erpTagDeletedToast"));
                      resetForm();
                    });
                  }}
                >
                  {t("erpTagDeleteConfirm")}
                </Button>
              )}
            </>
          )}
        </div>
        {form.success && <p role="status">{form.success}</p>}
      </form>
    </section>
  );
}
