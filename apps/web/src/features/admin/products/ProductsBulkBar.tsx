"use client";
import { useState } from "react";
import { useLocale } from "@/features/account/AppProviders";
import { useAuthForm } from "@/features/staff/useErp";
import { adminApi } from "@/lib/api/admin.api";
import { emitToast } from "@/lib/toast";
import { Button } from "@/components/ui/Button";
import { ErpState, saveFile } from "@/components/admin/ErpUi";
import type * as C from "@/types/catalog.types";
import type { BulkProductAction, BulkProductsResult } from "@/types/admin.types";

type SubPanel = "ADD_TAGS" | "REMOVE_TAGS" | "SET_STUDIO" | null;

export function ProductsBulkBar({
  selectedIds,
  tags,
  studios,
  onClear,
  onCompleted,
}: {
  selectedIds: Set<string>;
  tags: C.Tag[];
  studios: C.Studio[];
  onClear: () => void;
  onCompleted: () => void;
}) {
  const { t: copy } = useLocale();
  const form = useAuthForm();
  const [subPanel, setSubPanel] = useState<SubPanel>(null);
  const [pickedTags, setPickedTags] = useState<string[]>([]);
  const [pickedStudio, setPickedStudio] = useState("");
  const [lastResult, setLastResult] = useState<BulkProductsResult | null>(null);

  if (selectedIds.size === 0 && !lastResult) return null;

  const ids = [...selectedIds];

  const runBulk = (action: BulkProductAction, extra?: { tagIds?: string[]; studioId?: string }) => {
    void form.run(async () => {
      const res = await adminApi.bulkProducts({ productIds: ids, action, ...extra });
      setLastResult(res.data);
      setSubPanel(null);
      setPickedTags([]);
      setPickedStudio("");
      emitToast({
        message: copy("erpInvBulkSuccess").replace("{n}", String(res.data.updatedCount)),
        tone: res.data.skipped.length ? "gold" : "celestial",
      });
      onCompleted();
      if (!res.data.skipped.length) {
        onClear();
      }
    });
  };

  return (
    <div className="erp-bulk-stack">
      {selectedIds.size > 0 && (
        <div
          className="erp-panel erp-bulk-bar"
          role="region"
          aria-label={copy("erpInvBulkSelected").replace("{n}", String(selectedIds.size))}
        >
          <strong className="tabular-nums">
            {copy("erpInvBulkSelected").replace("{n}", String(selectedIds.size))}
          </strong>
          <div className="erp-actions">
            <Button
              type="button"
              state={form.busy ? "loading" : "default"}
              onClick={() => runBulk("PUBLISH")}
            >
              {copy("erpInvBulkPublish")}
            </Button>
            <Button
              type="button"
              variant="secondary"
              disabled={form.busy}
              onClick={() => runBulk("UNPUBLISH")}
            >
              {copy("erpInvBulkUnpublish")}
            </Button>
            <Button
              type="button"
              variant="secondary"
              disabled={form.busy}
              onClick={() => setSubPanel((p) => (p === "ADD_TAGS" ? null : "ADD_TAGS"))}
            >
              {copy("erpInvBulkAddTags")}
            </Button>
            <Button
              type="button"
              variant="secondary"
              disabled={form.busy}
              onClick={() => setSubPanel((p) => (p === "REMOVE_TAGS" ? null : "REMOVE_TAGS"))}
            >
              {copy("erpInvBulkRemoveTags")}
            </Button>
            <Button
              type="button"
              variant="secondary"
              disabled={form.busy}
              onClick={() => setSubPanel((p) => (p === "SET_STUDIO" ? null : "SET_STUDIO"))}
            >
              {copy("erpInvBulkSetStudio")}
            </Button>
            <Button
              type="button"
              variant="secondary"
              disabled={form.busy}
              onClick={() => {
                void form.run(async () => {
                  saveFile(
                    await adminApi.exportInventory("xlsx", { productIds: ids }),
                    `inventory-selected.xlsx`,
                  );
                  emitToast({ message: copy("erpToastExported"), tone: "celestial" });
                });
              }}
            >
              {copy("erpInvBulkExport")}
            </Button>
            <Button
              type="button"
              variant="secondary"
              disabled={form.busy}
              onClick={() => {
                setSubPanel(null);
                setLastResult(null);
                onClear();
              }}
            >
              {copy("close")}
            </Button>
          </div>
        </div>
      )}

      {subPanel && selectedIds.size > 0 && (
        <div className="erp-panel erp-bulk-subpanel">
          {(subPanel === "ADD_TAGS" || subPanel === "REMOVE_TAGS") && (
            <>
              <p className="erp-section-title">{copy("erpInvBulkPickTags")}</p>
              <div className="erp-chip-row">
                {tags.map((tag) => {
                  const active = pickedTags.includes(tag.id);
                  return (
                    <button
                      key={tag.id}
                      type="button"
                      className="erp-chip-btn"
                      data-active={active ? "true" : undefined}
                      onClick={() =>
                        setPickedTags((prev) =>
                          prev.includes(tag.id)
                            ? prev.filter((id) => id !== tag.id)
                            : prev.length >= 10
                              ? prev
                              : [...prev, tag.id],
                        )
                      }
                    >
                      {tag.nameVi}
                    </button>
                  );
                })}
              </div>
              <div className="erp-actions">
                <Button
                  type="button"
                  disabled={!pickedTags.length || form.busy}
                  state={form.busy ? "loading" : "default"}
                  onClick={() => runBulk(subPanel, { tagIds: pickedTags })}
                >
                  {copy("erpInvBulkApply")} ({pickedTags.length})
                </Button>
                <Button type="button" variant="secondary" onClick={() => setSubPanel(null)}>
                  {copy("close")}
                </Button>
              </div>
            </>
          )}

          {subPanel === "SET_STUDIO" && (
            <div className="erp-actions erp-filter-bar">
              <label>
                {copy("erpInvBulkPickStudio")}
                <select
                  className="ww-input"
                  value={pickedStudio}
                  onChange={(e) => setPickedStudio(e.target.value)}
                >
                  <option value="">{copy("erp176")}</option>
                  {studios
                    .filter((s) => s.isActive)
                    .map((studio) => (
                      <option key={studio.id} value={studio.id}>
                        {studio.slug === "other" ? copy("studioOther") : studio.name}
                      </option>
                    ))}
                </select>
              </label>
              <Button
                type="button"
                disabled={!pickedStudio || form.busy}
                state={form.busy ? "loading" : "default"}
                onClick={() => runBulk("SET_STUDIO", { studioId: pickedStudio })}
              >
                {copy("erpInvBulkApply")}
              </Button>
              <Button type="button" variant="secondary" onClick={() => setSubPanel(null)}>
                {copy("close")}
              </Button>
            </div>
          )}
        </div>
      )}

      <ErpState error={form.error} />

      {lastResult && lastResult.skipped.length > 0 && (
        <div className="erp-panel erp-bulk-skipped" role="status">
          <div className="erp-alert-head">
            <p>
              <strong>
                {copy("erpInvBulkSuccess").replace("{n}", String(lastResult.updatedCount))}
              </strong>{" "}
              {copy("erpInvBulkSkipped").replace("{n}", String(lastResult.skipped.length))}
            </p>
            <Button type="button" variant="secondary" onClick={() => setLastResult(null)}>
              {copy("close")}
            </Button>
          </div>
          <ul className="erp-skipped-list">
            {lastResult.skipped.map((item) => (
              <li key={item.id}>
                <strong>{item.titleVi}</strong>: {item.reason}
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  );
}
