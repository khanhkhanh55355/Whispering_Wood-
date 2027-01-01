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
  failValidation,
  isValidSlug,
  requireTrimmed,
  toSlug,
} from "@/lib/validation";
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
  const [search, setSearch] = useState("");
  const list = useResource(allTags, `admin-tags:${revision}`);
  const filteredTags = (list.data ?? []).filter((tag) => {
    const term = search.trim().toLowerCase();
    if (!term) return true;
    return `${tag.nameVi} ${tag.slug}`.toLowerCase().includes(term);
  });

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

      <div className="erp-actions erp-filter-bar">
        <label className="erp-filter-search">
          {t("erp29")}
          <input
            type="search"
            className="ww-input"
            placeholder={t("erpTagSearchPlaceholder")}
            value={search}
            onChange={(e) => setSearch(e.target.value)}
          />
        </label>
      </div>

      <ErpState loading={list.loading} error={list.error} retry={list.retry} />

      {list.data && (
        <div className="erp-table-wrap">
          <table className="erp-table">
            <thead>
              <tr>
                <th>{t("erpTagName")}</th>
                <th>{t("erp75")}</th>
              </tr>
            </thead>
            <tbody>
              {filteredTags.map((tag) => (
                <tr key={tag.id}>
                  <td>{tag.nameVi}</td>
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
          {!filteredTags.length && <p className="erp-panel">{t("erpTagsEmpty")}</p>}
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
              "Vui lòng nhập tên Tag.",
              255,
            );
            const slug = editing?.slug ?? toSlug(nameVi);
            if (!isValidSlug(slug)) {
              failValidation("Tên Tag cần có chữ cái hoặc số hợp lệ.");
            }
            const body: TagInput = {
              slug,
              nameVi,
              nameEn: null,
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
        <Input
          name="nameVi"
          label={t("erpTagName")}
          required
          maxLength={255}
          defaultValue={editing?.nameVi ?? ""}
        />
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
