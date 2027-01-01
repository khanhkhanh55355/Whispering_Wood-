"use client";
import { useEffect, useState } from "react";
import { ErpHeading } from "@/components/admin/ErpUi";
import { Button } from "@/components/ui/Button";
import { DatePickerInput } from "@/components/ui/DatePickerInput";
import type { OrderStatus } from "@/types/orders.types";
import { statuses } from "./orderFilters";
import type { OrdersPageContext } from "./useOrdersPage";
export function OrderFiltersBar({
  copy,
  label,
  status,
  q,
  overdueEta,
  from,
  to,
  selectedIds,
  setSelectedIds,
  exporting,
  quickForm,
  admin,
  resource,
  updateParams,
  handleBulkConfirm,
  handleExportCsv,
  savedViews,
}: Pick<
  OrdersPageContext,
  | "copy"
  | "label"
  | "status"
  | "q"
  | "overdueEta"
  | "from"
  | "to"
  | "selectedIds"
  | "setSelectedIds"
  | "exporting"
  | "quickForm"
  | "admin"
  | "resource"
  | "updateParams"
  | "handleBulkConfirm"
  | "handleExportCsv"
  | "savedViews"
>) {
  const [qDraft, setQDraft] = useState(q);
  useEffect(() => {
    setQDraft(q);
  }, [q]);
  useEffect(() => {
    if (qDraft === q) return;
    const timer = window.setTimeout(() => {
      updateParams({ q: qDraft.trim() || null });
    }, 240);
    return () => window.clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [qDraft]);
  const hasFilters = Boolean(status || q || overdueEta || from || to);

  return (
    <>
      <ErpHeading title={copy("erp331")}>
        <Button
          variant="secondary"
          state={exporting ? "loading" : "default"}
          onClick={handleExportCsv}
        >
          {copy("erpExportOrdersCsv")}
        </Button>
      </ErpHeading>
      <div className="erp-saved-views" role="group" aria-label={copy("erp74")}>
        {savedViews.map((view) => (
          <button
            key={view.key}
            type="button"
            className="erp-tab"
            aria-pressed={view.active}
            onClick={view.onClick}
          >
            <span>{view.label}</span>
            {typeof view.count === "number" && (
              <span className="erp-tab-count tabular-nums">{view.count}</span>
            )}
          </button>
        ))}
      </div>
      <div className="erp-actions erp-filter-bar">
        <label>
          {copy("erp74")}{" "}
          <select
            className="ww-input"
            value={status ?? ""}
            onChange={(e) => {
              const nextStatus = (e.target.value as OrderStatus) || null;
              updateParams({ status: nextStatus, overdueEta: null });
            }}
          >
            <option value="">{copy("erp332")}</option>
            {statuses.map((s) => (
              <option key={s} value={s}>
                {label(s)}
              </option>
            ))}
          </select>
        </label>
        <label>
          {copy("erp29")}
          <input
            className="ww-input"
            placeholder={copy("erp30")}
            maxLength={255}
            value={qDraft}
            onChange={(e) => setQDraft(e.target.value)}
          />
        </label>
        <div className="ww-field">
          <label htmlFor="erp-orders-date-from">{copy("erpDateFrom")}</label>
          <DatePickerInput
            id="erp-orders-date-from"
            mode="date"
            value={from}
            max={to || undefined}
            onValueChange={(next) => updateParams({ from: next || null })}
          />
        </div>
        <div className="ww-field">
          <label htmlFor="erp-orders-date-to">{copy("erpDateTo")}</label>
          <DatePickerInput
            id="erp-orders-date-to"
            mode="date"
            value={to}
            min={from || undefined}
            onValueChange={(next) => updateParams({ to: next || null })}
          />
        </div>
        <Button variant="secondary" onClick={resource.retry}>
          {copy("erp334")}
        </Button>
        {hasFilters && (
          <Button
            type="button"
            variant="secondary"
            onClick={() => {
              setQDraft("");
              updateParams({ status: null, q: null, overdueEta: null, from: null, to: null });
            }}
          >
            {copy("erpInvClearFilters")}
          </Button>
        )}
      </div>
      {!admin && selectedIds.size > 0 && (
        <div
          className="erp-panel erp-bulk-bar"
          role="region"
          aria-label={copy("erpBulkConfirmBtn")}
        >
          <span className="tabular-nums">
            {copy("erpBulkSelected").replace("{n}", String(selectedIds.size))}
          </span>
          <div className="erp-actions">
            <Button state={quickForm.busy ? "loading" : "default"} onClick={handleBulkConfirm}>
              {copy("erpBulkConfirmBtn")}
            </Button>
            <Button
              variant="secondary"
              disabled={quickForm.busy}
              onClick={() => setSelectedIds(new Set())}
            >
              {copy("close")}
            </Button>
          </div>
        </div>
      )}
    </>
  );
}
