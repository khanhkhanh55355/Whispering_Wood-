"use client";
import { useState, type DragEvent } from "react";
import { Download, Upload } from "lucide-react";
import { useLocale } from "@/features/account/AppProviders";
import { Modal } from "@/components/ui/Modal";
import { Button } from "@/components/ui/Button";
import { adminApi } from "@/lib/api/admin.api";
import { emitToast } from "@/lib/toast";
import { useAuthForm } from "@/features/staff/useErp";
import { ErpState, StatusBadge, saveFile } from "./ErpUi";
import type { InventoryImportResult } from "@/types/catalog.types";

export function InventoryExcelModal({
  close,
  saved,
}: {
  close: () => void;
  saved: () => void;
}) {
  const { t: copy, label, locale } = useLocale();
  const [file, setFile] = useState<File>();
  const [preview, setPreview] = useState<InventoryImportResult>();
  const [done, setDone] = useState(false);
  const [dragging, setDragging] = useState(false);
  const form = useAuthForm();

  const pickFile = (next?: File) => {
    setFile(next);
    setPreview(undefined);
    setDone(false);
  };

  const onDrop = (e: DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    setDragging(false);
    if (form.busy) return;
    const dropped = e.dataTransfer.files?.[0];
    if (dropped && /\.(xlsx|csv)$/i.test(dropped.name)) {
      pickFile(dropped);
    }
  };

  const downloadTemplate = (format: "xlsx" | "csv") => {
    void form.run(async () => {
      saveFile(
        await adminApi.exportInventory(format, { template: true }),
        `inventory-template.${format}`,
      );
      emitToast({ message: copy("erpToastExported"), tone: "celestial" });
    });
  };

  return (
    <Modal
      size="lg"
      open
      title={copy("erp44")}
      onClose={() => {
        if (!form.busy) close();
      }}
    >
      <div className="erp-form">
        <div
          className="erp-dropzone"
          data-dragging={dragging ? "true" : undefined}
          onDragOver={(e) => {
            e.preventDefault();
            if (!form.busy) setDragging(true);
          }}
          onDragLeave={() => setDragging(false)}
          onDrop={onDrop}
        >
          <Upload size={18} aria-hidden="true" />
          <label className="erp-dropzone-label">
            <span>{copy("erp45")}</span>
            <input
              className="ww-input"
              type="file"
              accept=".xlsx,.csv"
              disabled={form.busy}
              onChange={(e) => pickFile(e.target.files?.[0])}
            />
          </label>
          <small className="ww-muted">
            {file
              ? `${file.name} (${Math.max(1, Math.round(file.size / 1024))} KB)`
              : copy("erpInvExcelDropHint")}
          </small>
        </div>

        <div className="erp-panel erp-excel-guide">
          <p>{copy("erp46")}</p>
          <small className="ww-muted">{copy("erpInvExcelColumnsHint")}</small>
          <div className="erp-actions">
            <Button
              type="button"
              variant="secondary"
              disabled={form.busy}
              onClick={() => downloadTemplate("xlsx")}
            >
              <Download size={14} aria-hidden="true" />
              <span>{copy("erpInvExcelDownloadTplXlsx")}</span>
            </Button>
            <Button
              type="button"
              variant="secondary"
              disabled={form.busy}
              onClick={() => downloadTemplate("csv")}
            >
              <Download size={14} aria-hidden="true" />
              <span>{copy("erpInvExcelDownloadTplCsv")}</span>
            </Button>
          </div>
        </div>

        <ErpState error={form.error} />
        <Button
          disabled={!file || done}
          state={form.busy ? "loading" : "default"}
          onClick={() => {
            void form.run(async () => {
              setPreview(undefined);
              const result = await adminApi.importInventory(file!, true);
              setPreview(result.data);
            });
          }}
        >
          {copy("erp47")}
        </Button>

        {preview && (
          <div className="erp-panel erp-dry-run">
            <h3>
              {copy("erp48")} {file?.name}
            </h3>
            <p className="tabular-nums">
              {preview.changes.filter((c) => !c.isNew).length} {copy("erp49")} ·{" "}
              {preview.changes.filter((c) => c.isNew).length} {copy("erp50")} ·{" "}
              {preview.errors.length} {copy("erp51")}
            </p>
            {preview.errors.map((e, i) => (
              <p key={i} className="ww-error">
                {copy("erp52")} {e.row} · {label(e.field, "erp138")}:{" "}
                {e.issue?.replace(/<[^>]*>/g, "").replace(/[\u0000-\u001f\u007f]/g, " ").trim() ||
                  copy("checkSpreadsheetValue")}
              </p>
            ))}
            <div className="erp-table-wrap">
              <table className="erp-table">
                <thead>
                  <tr>
                    <th>{copy("erp54")}</th>
                    <th>{copy("erpInvExcelColType")}</th>
                    <th>{copy("erp55")}</th>
                    <th>{copy("erp56")}</th>
                    <th>{copy("erpInvExcelColMode")}</th>
                  </tr>
                </thead>
                <tbody>
                  {preview.changes.map((c) => {
                    const modeChanged =
                      c.beforeEtaText !== c.afterEtaText ||
                      c.beforeAllowOrder !== c.afterAllowOrder ||
                      c.beforeIsPreOrder !== c.afterIsPreOrder;
                    const modeLabel = c.afterIsPreOrder
                      ? label("PRE_ORDER")
                      : c.afterAllowOrder
                        ? label("ORDER")
                        : label("IN_STOCK");
                    return (
                      <tr key={c.row}>
                        <td className="tabular-nums">
                          <strong>{c.sku}</strong>
                          {c.waitingRestockQty > 0 && (
                            <p className="ww-error">
                              {copy("waitingRestockHint").replace(
                                "{n}",
                                String(c.waitingRestockQty),
                              )}
                            </p>
                          )}
                        </td>
                        <td>
                          <StatusBadge tone={c.isNew ? "gold" : "celestial"}>
                            {c.isNew ? copy("erpInvExcelTypeNew") : copy("erpInvExcelTypeUpdate")}
                          </StatusBadge>
                        </td>
                        <td className="tabular-nums">
                          {c.beforeStock ?? copy("erp57")} → <strong>{c.afterStock}</strong>
                        </td>
                        <td className="tabular-nums">
                          {c.beforePrice !== null
                            ? `${c.beforePrice.toLocaleString(locale)}đ`
                            : copy("erp57")}{" "}
                          → <strong>{c.afterPrice.toLocaleString(locale)}đ</strong>
                        </td>
                        <td>
                          {c.afterEtaText || modeChanged ? (
                            <span>
                              {modeLabel}
                              {c.afterEtaText ? ` · ${c.afterEtaText}` : ""}
                            </span>
                          ) : (
                            <span className="ww-muted">—</span>
                          )}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
            <Button
              disabled={preview.errors.length > 0 || !preview.changes.length || done}
              state={form.busy ? "loading" : "default"}
              onClick={() => {
                void form.run(async () => {
                  const result = await adminApi.importInventory(
                    file!,
                    false,
                    preview.dryRunSnapshotHash,
                  );
                  setDone(true);
                  const msg = `${copy("saved")}: ${result.data.imported} ${copy("erp54")}`;
                  form.setSuccess(msg);
                  emitToast({ message: msg, tone: "celestial" });
                  saved();
                });
              }}
            >
              {copy("erp59")}
            </Button>
          </div>
        )}
        {form.success && <p role="status">{form.success}</p>}
      </div>
    </Modal>
  );
}
