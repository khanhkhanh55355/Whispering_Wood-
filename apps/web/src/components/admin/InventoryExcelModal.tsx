"use client";
import { useLocale } from "@/features/account/AppProviders";
import { useState } from "react";
import { Modal } from "@/components/ui/Modal";
import { Button } from "@/components/ui/Button";
import { adminApi } from "@/lib/api/admin.api";
import { emitToast } from "@/lib/toast";
import { useAuthForm } from "@/features/staff/useErp";
import { ErpState } from "./ErpUi";
import type { InventoryImportResult } from "@/types/catalog.types";
export function InventoryExcelModal({
  close,
  saved,
}: {
  close: () => void;
  saved: () => void;
}) {
  const { t: copy, label } = useLocale();
  const [file, setFile] = useState<File>();
  const [preview, setPreview] = useState<InventoryImportResult>();
  const [done, setDone] = useState(false);
  const form = useAuthForm();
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
        <label>
          {copy("erp45")}<input
            className="ww-input"
            type="file"
            accept=".xlsx,.csv"
            disabled={form.busy}
            onChange={(e) => {
              setFile(e.target.files?.[0]);
              setPreview(undefined);
              setDone(false);
            }}
          />
        </label>
        <p>
          {copy("erp46")}</p>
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
          {copy("erp47")}</Button>
        {preview && (
          <div className="erp-panel erp-dry-run">
            <h3>{copy("erp48")}{" "}{file?.name}</h3>
            <p>
              {preview.changes.filter((c) => !c.isNew).length} {copy("erp49")}{" "}{" "}
              {preview.changes.filter((c) => c.isNew).length} {copy("erp50")}{" "}{" "}
              {preview.errors.length} {copy("erp51")}</p>
            {preview.errors.map((e, i) => (
              <p key={i} className="ww-error">
                {copy("erp52")}{" "}{e.row} · {label(e.field, 'erp138')}: {e.issue?.replace(/<[^>]*>/g, '').replace(/[\u0000-\u001f\u007f]/g, ' ').trim() || copy('checkSpreadsheetValue')}
              </p>
            ))}
            <div className="erp-table-wrap">
              <table className="erp-table">
                <thead>
                  <tr>
                    <th>{copy("erp54")}</th>
                    <th>{copy("erp55")}</th>
                    <th>{copy("erp56")}</th>
                  </tr>
                </thead>
                <tbody>
                  {preview.changes.map((c) => (
                    <tr key={c.row}>
                      <td>{c.sku}{c.waitingRestockQty > 0 && <p className="ww-error">{copy("waitingRestockHint").replace("{n}", String(c.waitingRestockQty))}</p>}</td>
                      <td>
                        {c.beforeStock ?? copy("erp57")} → {c.afterStock}
                      </td>
                      <td>
                        {c.beforePrice ?? copy("erp57")} → {c.afterPrice}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <Button
              disabled={
                preview.errors.length > 0 || !preview.changes.length || done
              }
              state={form.busy ? "loading" : "default"}
              onClick={() => {
                void form.run(async () => {
                  const result = await adminApi.importInventory(file!, false, preview.dryRunSnapshotHash);
                  setDone(true);
                  const msg = `${copy("saved")}: ${result.data.imported} ${copy("erp54")}`;
                  form.setSuccess(msg);
                  emitToast({ message: msg, tone: "celestial" });
                  saved();
                });
              }}
            >
              {copy("erp59")}</Button>
          </div>
        )}
        {form.success && <p role="status">{form.success}</p>}
      </div>
    </Modal>
  );
}
