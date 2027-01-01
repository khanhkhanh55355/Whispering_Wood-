"use client";
import { useLocale } from "@/features/account/AppProviders";
import { FinancialJournal, csvCell } from "./FinancialJournal";
import { useEffect, useState } from "react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { Check, Copy } from "lucide-react";
import { adminApi } from "@/lib/api/admin.api";
import { copyToClipboard, emitToast } from "@/lib/toast";
import { useAdminResource } from "./useAdmin";
import { useAuthForm } from "@/features/staff/useErp";
import {
  ErpHeading,
  ErpState,
  ErpTabs,
  Pager,
  StatusBadge,
  orderStatusTone,
  saveFile,
} from "@/components/admin/ErpUi";
import { Button } from "@/components/ui/Button";
import { DatePickerInput } from "@/components/ui/DatePickerInput";
import { Input } from "@/components/ui/Input";
import { Modal } from "@/components/ui/Modal";
import { BoneSkeleton } from "@/components/ui/BoneSkeleton";
import { ErpTableFixture } from "@/components/ui/SkeletonFixtures";
import type { UnmatchedPayment } from "@/types/orders.types";
import type { StaffOrder } from "@/types/support.types";
import { requireTrimmed } from "@/lib/validation";

type ReconcileTab = "unmatched" | "payments" | "refunds";
const RECONCILE_TABS: ReconcileTab[] = ["unmatched", "payments", "refunds"];

function detectOrderCode(content?: string | null): string | null {
  if (!content) return null;
  const full = content.toUpperCase().match(/\bWW\d{13}[A-F0-9]{8}\b/);
  if (full) return full[0];
  const short = content.toUpperCase().match(/\bWW[A-Z0-9]{6,24}\b/);
  return short ? short[0] : null;
}

export function ReconciliationPage() {
  const { t: copy, locale, label } = useLocale();
  const params = useSearchParams();
  const router = useRouter();
  const path = usePathname();
  const tabParam = params.get("tab");
  const activeTab: ReconcileTab =
    tabParam && RECONCILE_TABS.includes(tabParam as ReconcileTab)
      ? (tabParam as ReconcileTab)
      : "unmatched";
  const selectTab = (nextTab: ReconcileTab) => {
    const next = new URLSearchParams(params.toString());
    if (nextTab === "unmatched") next.delete("tab");
    else next.set("tab", nextTab);
    const qs = next.toString();
    router.replace(qs ? `${path}?${qs}` : path, { scroll: false });
  };

  const [page, setPage] = useState(1);
  const list = useAdminResource(
    () => adminApi.unmatched({ page }),
    `unmatched:${page}`,
    activeTab === "unmatched",
  );
  const report = useAdminResource(adminApi.dashboard, "report");
  const [selected, setSelected] = useState<UnmatchedPayment | null>(null);
  const [checked, setChecked] = useState<string[]>([]);
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [periodFrom, setPeriodFrom] = useState("");
  const [periodTo, setPeriodTo] = useState("");
  const [exportingPeriod, setExportingPeriod] = useState(false);

  const handleExportPeriod = () => {
    setExportingPeriod(true);
    const query = periodFrom && periodTo && periodFrom <= periodTo
      ? { from: periodFrom, to: periodTo }
      : { range: "30d" as const };
    void adminApi
      .analytics(query)
      .then((res) => {
        const d = res.data;
        const rows: (string | number)[][] = [
          [copy("erp271"), copy("erp272")],
          [copy("erp273"), d.summary.netRevenue],
          [copy("erp274"), d.summary.netBankCash],
          [copy("erp275"), d.summary.totalOrders],
          [copy("erp276"), d.summary.refundedOrders],
          [copy("erp277"), d.summary.cancelledOrders],
          ...(d.qrFunnel ? [[copy("erpAnalyticsQrRate"), `${d.qrFunnel.conversionRate}%`]] : []),
          ...(d.customerMetrics ? [[copy("erpAnalyticsFreeShipRate"), `${d.customerMetrics.freeShipRate}%`]] : []),
        ];
        const suffix = periodFrom && periodTo ? `${periodFrom}_${periodTo}` : "30d";
        saveFile(
          new Blob(["\uFEFF" + rows.map((r) => r.map(csvCell).join(",")).join("\r\n")], {
            type: "text/csv;charset=utf-8",
          }),
          `bao-cao-ky-${suffix}.csv`,
        );
        emitToast({ message: copy("erpToastExported"), tone: "celestial" });
      })
      .finally(() => setExportingPeriod(false));
  };

  const handleCopyContent = (id: string, text: string) => {
    void copyToClipboard(text).then(() => {
      setCopiedId(id);
      emitToast({ message: `${copy("erpCopied")}: ${text}`, tone: "celestial", durationMs: 2200 });
      window.setTimeout(() => setCopiedId((prev) => (prev === id ? null : prev)), 1800);
    });
  };

  const unmatchedRows = list.data?.data ?? [];
  const checkedRows = unmatchedRows.filter((row) => checked.includes(row.id));
  const checkedTotalAmount = checkedRows.reduce((sum, row) => sum + row.amount, 0);
  const unmatchedCount = report.data?.data.unmatchedPayments ?? list.data?.meta?.total;

  return (
    <>
      <ErpHeading title={copy("erp270")}>
        <div className="erp-actions">
          <DatePickerInput
            mode="date"
            aria-label={copy("erpDateFrom")}
            value={periodFrom}
            max={periodTo || undefined}
            onValueChange={setPeriodFrom}
          />
          <DatePickerInput
            mode="date"
            aria-label={copy("erpDateTo")}
            value={periodTo}
            min={periodFrom || undefined}
            onValueChange={setPeriodTo}
          />
          <Button variant="secondary" state={exportingPeriod ? "loading" : "default"} onClick={handleExportPeriod}>
            {copy("erpExportPeriodCsv")}
          </Button>
          <Button
            disabled={!report.data}
            onClick={() => {
              const d = report.data!.data;
              const rows = [
                [copy("erp271"), copy("erp272")],
                [copy("erp273"), d.netRevenue],
                [copy("erp274"), d.netBankCash],
                [copy("erp275"), d.totalOrders],
                [copy("erp276"), d.refundedOrders],
                [copy("erp277"), d.cancelledOrders],
                [copy("erp278"), d.refundRate],
                [copy("erp279"), d.cancellationRate],
              ];
              saveFile(
                new Blob(["\uFEFF" + rows.map((r) => r.map(csvCell).join(",")).join("\r\n")], {
                  type: "text/csv;charset=utf-8",
                }),
                "bao-cao-toan-ky.csv",
              );
              emitToast({ message: copy("erpToastExported"), tone: "celestial" });
            }}
          >
            {copy("erp280")}
          </Button>
        </div>
      </ErpHeading>
      <ErpState {...report} />
      {report.data && (
        <div className="erp-grid">
          <section className="erp-panel">
            <h2>{copy("erp273")}</h2>
            <p className="erp-money text-3xl tabular-nums">
              {report.data.data.netRevenue.toLocaleString(locale)}đ
            </p>
            <p>{copy("erp281")}</p>
          </section>
          <section className="erp-panel">
            <h2>{copy("erp282")}</h2>
            <p className="tabular-nums">
              {report.data.data.refundedOrders} {copy("erp283")}{" "}
              {(report.data.data.refundRate * 100).toFixed(2)}%
            </p>
            <p className="tabular-nums">
              {report.data.data.cancelledOrders} {copy("erp285")}{" "}
              {(report.data.data.cancellationRate * 100).toFixed(2)}%
            </p>
            <p className="tabular-nums">
              {copy("erp286")}{" "}
              {report.data.data.netBankCash.toLocaleString(locale)}đ
            </p>
          </section>
        </div>
      )}

      <ErpTabs
        label={copy("erpTabAria")}
        active={activeTab}
        onSelect={selectTab}
        tabs={[
          {
            key: "unmatched",
            label:
              typeof unmatchedCount === "number" && unmatchedCount > 0
                ? `${copy("erpReconcileTabUnmatched")} (${unmatchedCount})`
                : copy("erpReconcileTabUnmatched"),
            dotTone: typeof unmatchedCount === "number" && unmatchedCount > 0 ? "error" : "neutral",
          },
          { key: "payments", label: copy("erpReconcileTabPayments") },
          { key: "refunds", label: copy("erpReconcileTabRefunds") },
        ]}
      />

      {activeTab === "unmatched" && (
        <>
          {checked.length > 0 && (
            <div className="erp-panel erp-bulk-bar" role="region" aria-label={copy("erpReconcileBulkMatchBtn")}>
              <span className="tabular-nums">
                {copy("erpReconcileBulkSummary")
                  .replace("{n}", String(checked.length))
                  .replace("{amount}", checkedTotalAmount.toLocaleString(locale))}
              </span>
              <div className="erp-actions">
                <Button
                  type="button"
                  onClick={() => {
                    const first = checkedRows[0];
                    if (first) setSelected(first);
                  }}
                >
                  {copy("erpReconcileBulkMatchBtn")}
                </Button>
                <Button type="button" variant="secondary" onClick={() => setChecked([])}>
                  {copy("close")}
                </Button>
              </div>
            </div>
          )}

          <ErpState error={list.error} retry={list.retry} />
          <BoneSkeleton
            name="erp-reconciliation-table"
            surface="erp"
            loading={list.loading}
            fixture={<ErpTableFixture cols={5} rows={4} />}
          >
            {list.data && (
              <>
                <div className="erp-table-wrap">
                  <table className="erp-table">
                    <thead>
                      <tr>
                        <th>{copy("selectPayments")}</th>
                        <th>{copy("erp288")}</th>
                        <th>{copy("erp289")}</th>
                        <th>{copy("erp138")}</th>
                        <th>{copy("erp1")}</th>
                        <th>{copy("erp75")}</th>
                      </tr>
                    </thead>
                    <tbody>
                      {unmatchedRows.map((p) => (
                        <tr key={p.id}>
                          <td>
                            <input
                              type="checkbox"
                              aria-label={`${copy("selectPayments")}: ${p.sepayTxId}`}
                              disabled={p.status !== "UNMATCHED"}
                              checked={checked.includes(p.id)}
                              onChange={(event) =>
                                setChecked((previous) =>
                                  event.target.checked
                                    ? [...previous, p.id]
                                    : previous.filter((id) => id !== p.id),
                                )
                              }
                            />
                          </td>
                          <td className="tabular-nums">{p.sepayTxId}</td>
                          <td className="erp-money tabular-nums">
                            {p.amount.toLocaleString(locale)}đ
                          </td>
                          <td>{p.content}</td>
                          <td className="tabular-nums">
                            {new Date(p.receivedAt).toLocaleString(locale, {
                              timeZone: "Asia/Ho_Chi_Minh",
                            })}
                          </td>
                          <td>
                            <div className="erp-actions">
                              <Button
                                disabled={p.status !== "UNMATCHED"}
                                onClick={() => {
                                  setSelected(p);
                                  setChecked((previous) =>
                                    previous.includes(p.id) ? previous : [...previous, p.id],
                                  );
                                }}
                              >
                                {copy("erp290")}
                              </Button>
                              <Button
                                variant="secondary"
                                data-copied={copiedId === p.id ? "true" : undefined}
                                onClick={() => handleCopyContent(p.id, p.content || p.sepayTxId)}
                              >
                                {copiedId === p.id ? <Check size={14} aria-hidden="true" /> : <Copy size={14} aria-hidden="true" />}
                                <span>{copiedId === p.id ? copy("erpCopied") : copy("erpCopyContent")}</span>
                              </Button>
                            </div>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                  {!unmatchedRows.length && (
                    <p className="erp-panel">{copy("erp292")}</p>
                  )}
                </div>
                <Pager
                  page={page}
                  onPage={setPage}
                  total={list.data.meta?.total ?? 0}
                />
              </>
            )}
          </BoneSkeleton>
          <section className="erp-panel">
            <h2>{copy("erp296")}</h2>
            <p>{copy("erp297")}</p>
          </section>
        </>
      )}

      {activeTab === "payments" && <FinancialJournal key="payments" fixedKind="payments" />}
      {activeTab === "refunds" && <FinancialJournal key="refunds" fixedKind="refunds" />}

      {selected && (
        <MatchPaymentModal
          key={`${selected.id}:${checked.join(",")}`}
          selected={selected}
          selectedIds={checked.length ? checked : [selected.id]}
          selectedRows={unmatchedRows.filter((row) =>
            (checked.length ? checked : [selected.id]).includes(row.id),
          )}
          label={label}
          onClose={() => setSelected(null)}
          onMatched={() => {
            setSelected(null);
            setChecked([]);
            list.retry();
            report.retry();
            emitToast({ message: copy("erpToastPaymentMatched"), tone: "celestial" });
          }}
        />
      )}
    </>
  );
}

function MatchPaymentModal({
  selected,
  selectedIds,
  selectedRows,
  label,
  onClose,
  onMatched,
}: {
  selected: UnmatchedPayment;
  selectedIds: string[];
  selectedRows: UnmatchedPayment[];
  label: (value: string) => string;
  onClose: () => void;
  onMatched: () => void;
}) {
  const { t: copy, locale } = useLocale();
  const form = useAuthForm();
  const detected = detectOrderCode(selected.content);
  const [orderCode, setOrderCode] = useState(detected ?? "");
  const [suggestions, setSuggestions] = useState<StaffOrder[]>([]);
  const [pickedOrder, setPickedOrder] = useState<StaffOrder | null>(null);
  const [searching, setSearching] = useState(false);

  const totalSelectedAmount = selectedRows.length
    ? selectedRows.reduce((sum, row) => sum + row.amount, 0)
    : selected.amount;

  useEffect(() => {
    const term = orderCode.trim();
    if (term.length < 2) {
      setSuggestions([]);
      setPickedOrder(null);
      return;
    }
    let active = true;
    setSearching(true);
    const timer = window.setTimeout(() => {
      void adminApi
        .orders({ q: term, limit: 6 }, { quiet: true })
        .then((res) => {
          if (!active) return;
          setSuggestions(res.data);
          const exact = res.data.find(
            (o) => o.orderCode.toUpperCase() === term.toUpperCase(),
          );
          if (exact) setPickedOrder(exact);
        })
        .catch(() => {
          if (active) setSuggestions([]);
        })
        .finally(() => {
          if (active) setSearching(false);
        });
    }, 200);
    return () => {
      active = false;
      window.clearTimeout(timer);
    };
  }, [orderCode]);

  const modalTitle =
    selectedIds.length > 1
      ? `${copy("erp290")} (${selectedIds.length})`
      : `${copy("erp290")} ${selected.sepayTxId}`;

  const diff = pickedOrder ? totalSelectedAmount - pickedOrder.finalAmount : null;

  return (
    <Modal
      open
      title={modalTitle}
      onClose={() => {
        if (!form.busy) onClose();
      }}
    >
      <form
        className="erp-form"
        onSubmit={(e) => {
          e.preventDefault();
          const d = new FormData(e.currentTarget);
          void form.run(async () => {
            await adminApi.matchPayment({
              unmatchedPaymentIds: selectedIds,
              orderCode: requireTrimmed(orderCode, "Vui lòng nhập mã đơn hàng.", 255),
              reason: requireTrimmed(d.get("reason"), "Vui lòng nhập lý do đối soát.", 1000),
            });
            onMatched();
          });
        }}
      >
        <p className="tabular-nums">
          <strong>{totalSelectedAmount.toLocaleString(locale)}{copy("erp163")}</strong>{" "}
          {selectedIds.length > 1
            ? selectedRows.map((row) => row.sepayTxId).join(", ")
            : selected.content}
        </p>
        {detected && (
          <p className="ww-notice tabular-nums">
            {copy("erpReconcileDetectedCode")} <strong>{detected}</strong>
          </p>
        )}
        <p className="ww-notice">{copy("rematchExpiredHint")}</p>
        <p className="tabular-nums">
          {copy("selectPayments")}: <strong>{selectedIds.length}</strong>
        </p>
        <Input
          label={copy("erp293")}
          name="code"
          value={orderCode}
          onChange={(e) => {
            setOrderCode(e.target.value);
            setPickedOrder(null);
          }}
          placeholder={copy("erpReconcileOrderSearchHint")}
          maxLength={255}
          required
        />
        {(searching || suggestions.length > 0) && !pickedOrder && (
          <div className="erp-picker-results" role="listbox" aria-label={copy("erp293")}>
            {searching && <p className="ww-muted erp-picker-empty">{copy("loading")}</p>}
            {suggestions.map((o) => (
              <button
                key={o.id}
                type="button"
                className="erp-picker-option"
                onClick={() => {
                  setOrderCode(o.orderCode);
                  setPickedOrder(o);
                }}
              >
                <span className="tabular-nums">
                  <strong>{o.orderCode}</strong> · {o.customerName}
                </span>
                <small className="ww-muted tabular-nums">
                  {o.finalAmount.toLocaleString(locale)}đ · {label(o.status)}
                </small>
              </button>
            ))}
          </div>
        )}
        {pickedOrder && diff !== null && (
          <div className="erp-panel erp-form">
            <div className="erp-actions">
              <strong className="tabular-nums">{pickedOrder.orderCode}</strong>
              <StatusBadge tone={orderStatusTone(pickedOrder.status)}>
                {label(pickedOrder.status)}
              </StatusBadge>
              <StatusBadge tone={diff === 0 ? "celestial" : diff > 0 ? "gold" : "error"}>
                {diff === 0
                  ? copy("erpReconcileMatchExact")
                  : diff > 0
                    ? copy("erpReconcileMatchOver")
                        .replace("{diff}", diff.toLocaleString(locale))
                        .replace("{orderAmount}", pickedOrder.finalAmount.toLocaleString(locale))
                    : copy("erpReconcileMatchUnder")
                        .replace("{diff}", Math.abs(diff).toLocaleString(locale))
                        .replace("{orderAmount}", pickedOrder.finalAmount.toLocaleString(locale))}
              </StatusBadge>
            </div>
            <small className="ww-muted tabular-nums">
              {pickedOrder.customerName} · {pickedOrder.customerPhone}
            </small>
          </div>
        )}
        <Input label={copy("erp294")} name="reason" maxLength={1000} required />
        <ErpState error={form.error} />
        <Button type="submit" state={form.busy ? "loading" : "default"}>
          {copy("erp295")}
        </Button>
      </form>
    </Modal>
  );
}
