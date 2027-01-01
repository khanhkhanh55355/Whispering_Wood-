"use client";
import { useState } from "react";
import { useLocale } from "@/features/account/AppProviders";
import { useResource } from "@/features/catalog/useResource";
import { invalidateStoreConfig } from "@/features/catalog/useStoreConfig";
import { useAuthForm } from "@/features/staff/useErp";
import { adminApi } from "@/lib/api/admin.api";
import { Button } from "@/components/ui/Button";
import { Input } from "@/components/ui/Input";
import { ErpState, StatusBadge } from "@/components/admin/ErpUi";
import { emitToast } from "@/lib/toast";
import { failValidation, isValidSlug, requireTrimmed, toSlug } from "@/lib/validation";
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
  const { t } = useLocale();
  const form = useAuthForm();
  const [editing, setEditing] = useState<Studio | null>(null);
  const [revision, setRevision] = useState(0);
  const list = useResource(allStudios, `studios:${revision}`);
  return (
    <section className="erp-form">
      <div className="erp-heading">
        <div>
          <h2 className="text-2xl">{t("studio")}</h2>
          <p className="ww-muted">{t("studioArchiveHint")}</p>
        </div>
        {editing && (
          <Button type="button" variant="secondary" onClick={() => setEditing(null)}>
            {t("close")}
          </Button>
        )}
      </div>
      <ErpState loading={list.loading} error={list.error} retry={list.retry} />
      {list.data && (
        <div className="erp-table-wrap">
          <table className="erp-table">
            <thead>
              <tr>
                <th>{t("studioName")}</th>
                <th>Slug</th>
                <th>{t("displayOrder")}</th>
                <th>{t("erp74")}</th>
                <th>{t("erp75")}</th>
              </tr>
            </thead>
            <tbody>
              {list.data.map((s) => (
                <tr key={s.id}>
                  <td><strong>{s.name}</strong></td>
                  <td className="ww-muted tabular-nums">{s.slug}</td>
                  <td className="tabular-nums">{s.sortOrder}</td>
                  <td>
                    <StatusBadge tone={s.isActive ? "celestial" : "rose"}>
                      {s.isActive ? t("studioActive") : t("studioArchived")}
                    </StatusBadge>
                  </td>
                  <td>
                    <Button variant="secondary" onClick={() => setEditing(s)}>
                      {t("erp187")}
                    </Button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      <form
        key={editing?.id ?? `new:${revision}`}
        className="erp-panel erp-form"
        onSubmit={(event) => {
          event.preventDefault();
          const data = new FormData(event.currentTarget);
          void form.run(async () => {
            const name = requireTrimmed(data.get("name"), "Vui lòng nhập tên Studio.", 120);
            const slug = editing?.slug ?? toSlug(name);
            if (!isValidSlug(slug)) {
              failValidation("Tên Studio cần có chữ cái hoặc số hợp lệ.");
            }
            const body = {
              name,
              slug,
              sortOrder: Number(data.get("sortOrder")),
              isActive: data.has("isActive"),
            };
            if (editing) await adminApi.updateStudio(editing.id, body);
            else await adminApi.createStudio(body);
            setEditing(null);
            setRevision((n) => n + 1);
            invalidateStoreConfig();
            form.setSuccess(t("saved"));
            emitToast({ message: t("saved"), tone: "celestial" });
          });
        }}
      >
        <h3>{editing ? `${t("erp187")}: ${editing.name}` : t("studio")}</h3>
        <ErpState error={form.error} />
        <div className="erp-grid">
          <Input
            name="name"
            label={t("studioName")}
            required
            maxLength={120}
            defaultValue={editing?.name ?? ""}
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
        </div>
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
          <Button type="submit" state={form.busy ? "loading" : "default"}>
            {t("save")}
          </Button>
          {editing && (
            <Button type="button" variant="secondary" onClick={() => setEditing(null)}>
              {t("close")}
            </Button>
          )}
        </div>
        {form.success && <p role="status" className="ww-success">{form.success}</p>}
      </form>
    </section>
  );
}
