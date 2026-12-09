"use client";
import { useLocale } from "@/features/account/AppProviders";
import { FinancialJournal } from "./FinancialJournal";
import { useState } from "react";
import { adminApi } from "@/lib/api/admin.api";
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
import type { UnmatchedPayment } from "@/types/orders.types";
export function ReconciliationPage() {
  const { t: copy, locale } = useLocale();
  const [page, setPage] = useState(1);
  const list = useAdminResource(
    () => adminApi.unmatched({ page }),
    `unmatched:${page}`,
  );
  const report = useAdminResource(adminApi.dashboard, "report");
  const [selected, setSelected] = useState<UnmatchedPayment | null>(null);
  const form = useAuthForm();
  return (
    <>
      <ErpHeading title={copy("erp270")}>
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
              new Blob(["\uFEFF" + rows.map((r) => r.join(",")).join("\r\n")], {
                type: "text/csv;charset=utf-8",
              }),
              "bao-cao-toan-ky.csv",
            );
          }}
        >
          {copy("erp280")}</Button>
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
      <ErpState {...list} />
      {list.data && (
        <>
          <div className="erp-table-wrap">
            <table className="erp-table">
              <thead>
                <tr>
                  <th>{copy("erp288")}</th>
                  <th>{copy("erp289")}</th>
                  <th>{copy("erp138")}</th>
                  <th>{copy("erp1")}</th>
                  <th>{copy("erp75")}</th>
                </tr>
              </thead>
              <tbody>
                {list.data.data.map((p) => (
                  <tr key={p.id}>
                    <td>{p.sepayTxId}</td>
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
                      <Button onClick={() => setSelected(p)}>
                        {copy("erp290")}</Button>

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
      {selected && (
        <Modal
          open
          title={`${copy("erp290")} ${selected.sepayTxId}`}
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
                  unmatchedPaymentId: selected.id,
                  orderCode: String(d.get("code")).trim(),
                  reason: String(d.get("reason")).trim(),
                });
                setSelected(null);
                list.retry();
                report.retry();
              });
            }}
          >
            <p>
              {selected.amount.toLocaleString(locale)}{copy("erp163")}{" "}{selected.content}
            </p>
            <Input label={copy("erp293")} name="code" required />
            <Input label={copy("erp294")} name="reason" required />
            <ErpState error={form.error} />
            <Button type="submit" state={form.busy ? "loading" : "default"}>
              {copy("erp295")}</Button>
          </form>
        </Modal>
      )}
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
