"use client";
import { useState } from "react";
import { Modal } from "@/components/ui/Modal";
import { Button } from "@/components/ui/Button";
import { adminApi } from "@/lib/api/admin.api";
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
  const [file, setFile] = useState<File>();
  const [preview, setPreview] = useState<InventoryImportResult>();
  const [done, setDone] = useState(false);
  const form = useAuthForm();
  return (
    <Modal
      open
      title="Import kho · Excel Dry-run"
      onClose={() => {
        if (!form.busy) close();
      }}
    >
      <div className="erp-form">
        <label>
          Tệp .xlsx / .csv
          <input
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
          Xuất Excel hiện tại để dùng đúng cột. Commit ghi InventoryLog và
          AuditLog; Backend kiểm tra lại toàn bộ dữ liệu trước khi ghi.
        </p>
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
          Kiểm tra Dry-run
        </Button>
        {preview && (
          <div className="erp-panel erp-dry-run">
            <h3>EXCEL DRY-RUN · {file?.name}</h3>
            <p>
              {preview.changes.filter((c) => !c.isNew).length} SKU cập nhật ·{" "}
              {preview.changes.filter((c) => c.isNew).length} SKU mới ·{" "}
              {preview.errors.length} lỗi
            </p>
            {preview.errors.map((e, i) => (
              <p key={i} className="ww-error">
                Dòng {e.row} · {e.field}: {e.issue}
              </p>
            ))}
            <div className="erp-table-wrap">
              <table className="erp-table">
                <thead>
                  <tr>
                    <th>SKU</th>
                    <th>Tồn trước → sau</th>
                    <th>Giá trước → sau</th>
                  </tr>
                </thead>
                <tbody>
                  {preview.changes.map((c) => (
                    <tr key={c.row}>
                      <td>{c.sku}</td>
                      <td>
                        {c.beforeStock ?? "Mới"} → {c.afterStock}
                      </td>
                      <td>
                        {c.beforePrice ?? "Mới"} → {c.afterPrice}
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
                  const result = await adminApi.importInventory(file!, false);
                  setDone(true);
                  form.setSuccess(
                    `Đã commit ${result.data.imported} SKU · InventoryLog đã ghi.`,
                  );
                  saved();
                });
              }}
            >
              Commit Excel ↗
            </Button>
          </div>
        )}
        {form.success && <p role="status">{form.success}</p>}
      </div>
    </Modal>
  );
}
