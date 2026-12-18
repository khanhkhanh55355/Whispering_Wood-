"use client";
import { useLocale } from "@/features/account/AppProviders";
import { FinancialJournal, csvCell } from "./FinancialJournal";
import { useState } from "react";
import { Check, Copy } from "lucide-react";
import { adminApi } from "@/lib/api/admin.api";
import { copyToClipboard, emitToast } from "@/lib/toast";
import { useAdminResource } from "./useAdmin";
import { useAuthForm } from "@/features/staff/useErp";
import {
  ErpHeading,
  ErpState,
  Pager,
  saveFile,
} from "@/components/admin/ErpUi";
import { AuditLogTable } from "@/components/admin/AuditLogTable";
import { Button } from "@/components/ui/Button";
import { Input } from "@/components/ui/Input";
import { Modal } from "@/components/ui/Modal";
import { BoneSkeleton } from "@/components/ui/BoneSkeleton";
import { ErpTableFixture } from "@/components/ui/SkeletonFixtures";
import type { UnmatchedPayment } from "@/types/orders.types";
import { requireTrimmed } from "@/lib/validation";
export function ReconciliationPage() {
  const { t: copy, locale } = useLocale();
  const [page, setPage] = useState(1);
  const list = useAdminResource(
    () => adminApi.unmatched({ page }),
    `unmatched:${page}`,
  );
  const report = useAdminResource(adminApi.dashboard, "report");
  const [selected, setSelected] = useState<UnmatchedPayment | null>(null);
  const [checked, setChecked] = useState<string[]>([]);
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [periodFrom, setPeriodFrom] = useState("");
  const [periodTo, setPeriodTo] = useState("");
  const [exportingPeriod, setExportingPeriod] = useState(false);
  const form = useAuthForm();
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
  return (
    <>
      <ErpHeading title={copy("erp270")}>
        <div className="erp-actions">
          <input
            type="date"
            className="ww-input"
            aria-label={copy("erpDateFrom")}
            value={periodFrom}
            max={periodTo || undefined}
            onChange={(e) => setPeriodFrom(e.target.value)}
          />
          <input
            type="date"
            className="ww-input"
            aria-label={copy("erpDateTo")}
            value={periodTo}
            min={periodFrom || undefined}
            onChange={(e) => setPeriodTo(e.target.value)}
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
            <p className="erp-money text-3xl">
              {report.data.data.netRevenue.toLocaleString(locale)}đ
            </p>
            <p>{copy("erp281")}</p>
          </section>
          <section className="erp-panel">
            <h2>{copy("erp282")}</h2>
            <p>
              {report.data.data.refundedOrders} {copy("erp283")}{" "}{" "}
              {(report.data.data.refundRate * 100).toFixed(2)}%
            </p>
            <p>
              {report.data.data.cancelledOrders} {copy("erp285")}{" "}{" "}
              {(report.data.data.cancellationRate * 100).toFixed(2)}%
            </p>
            <p>
              {copy("erp286")}{" "}{" "}
              {report.data.data.netBankCash.toLocaleString(locale)}đ
            </p>
          </section>
        </div>
      )}
      <h2 className="text-2xl">{copy("erp287")}</h2>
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
                    <th>{copy("selectPayments")}</th><th>{copy("erp288")}</th>
                    <th>{copy("erp289")}</th>
                    <th>{copy("erp138")}</th>
                    <th>{copy("erp1")}</th>
                    <th>{copy("erp75")}</th>
                  </tr>
                </thead>
                <tbody>
                  {list.data.data.map((p) => (
                    <tr key={p.id}>
                      <td><input type="checkbox" aria-label={`${copy("selectPayments")}: ${p.sepayTxId}`} disabled={p.status !== "UNMATCHED"} checked={checked.includes(p.id)} onChange={event => setChecked(previous => event.target.checked ? [...previous, p.id] : previous.filter(id => id !== p.id))} /></td><td>{p.sepayTxId}</td>
                      <td className="erp-money">
                        {p.amount.toLocaleString(locale)}đ
                      </td>
                      <td>{p.content}</td>
                      <td>
                        {new Date(p.receivedAt).toLocaleString(locale, {
                          timeZone: "Asia/Ho_Chi_Minh",
                        })}
                      </td>
                      <td>
                        <div className="erp-actions">
                          <Button disabled={p.status !== "UNMATCHED"} onClick={() => { setSelected(p); setChecked(previous => previous.includes(p.id) ? previous : [...previous, p.id]); }}>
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
              {!list.data.data.length && (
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
      {selected && (() => {
        const selectedIds = checked.length ? checked : [selected.id];
        const selectedRows = (list.data?.data ?? []).filter((row) => selectedIds.includes(row.id));
        const totalSelectedAmount = selectedRows.length
          ? selectedRows.reduce((sum, row) => sum + row.amount, 0)
          : selected.amount;
        const modalTitle =
          selectedIds.length > 1
            ? `${copy("erp290")} (${selectedIds.length})`
            : `${copy("erp290")} ${selected.sepayTxId}`;
        return (
        <Modal
          open
          title={modalTitle}
          onClose={() => {
            if (!form.busy) setSelected(null);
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
                  orderCode: requireTrimmed(d.get("code"), "Vui lòng nhập mã đơn hàng.", 255),
                  reason: requireTrimmed(d.get("reason"), "Vui lòng nhập lý do đối soát.", 1000),
                });
                setSelected(null); setChecked([]);
                list.retry();
                report.retry();
                emitToast({ message: copy("erpToastPaymentMatched"), tone: "celestial" });
              });
            }}
          >
            <p className="tabular-nums">
              {totalSelectedAmount.toLocaleString(locale)}{copy("erp163")}{" "}
              {selectedIds.length > 1
                ? selectedRows.map((row) => row.sepayTxId).join(", ")
                : selected.content}
            </p>
            <p className="ww-notice">{copy("rematchExpiredHint")}</p><p>{copy("selectPayments")}: {selectedIds.length}</p>
            <Input label={copy("erp293")} name="code" maxLength={255} required />
            <Input label={copy("erp294")} name="reason" maxLength={1000} required />
            <ErpState error={form.error} />
            <Button type="submit" state={form.busy ? "loading" : "default"}>
              {copy("erp295")}</Button>
          </form>
        </Modal>
        );
      })()}
      <section className="erp-panel">
        <h2>{copy("erp296")}</h2>
        <p>
          {copy("erp297")}</p>
      </section>
      <FinancialJournal />
      <AuditLogTable />
    </>
  );
}
