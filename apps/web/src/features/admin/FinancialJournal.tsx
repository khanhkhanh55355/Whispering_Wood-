"use client";
import { useLocale } from "@/features/account/AppProviders";
import { useState } from "react";
import { adminApi } from "@/lib/api/admin.api";
import { useAdminResource } from "./useAdmin";
import { useAuthForm } from "@/features/staff/useErp";
import { Button } from "@/components/ui/Button";
import { ErpState, Pager, saveFile } from "@/components/admin/ErpUi";
export function csvCell(value: unknown) {
  const text = String(value ?? "");
  return (
    '"' +
    (/^(?:\s*[=+\-@]|[\t\r\n])/.test(text) ? "'" : "") +
    text.replaceAll('"', '""') +
    '"'
  );
}
export function FinancialJournal() {
  const { t: copy, locale } = useLocale();
  const [kind, setKind] = useState<"payments" | "refunds">("payments");
  const [page, setPage] = useState(1);
  const payments = useAdminResource(
    () => adminApi.paymentJournal({ page }),
    `payments:${page}`,
    kind === "payments",
  );
  const refunds = useAdminResource(
    () => adminApi.refundJournal({ page }),
    `refunds:${page}`,
    kind === "refunds",
  );
  const form = useAuthForm();
  return (
    <section className="erp-form">
      <div className="erp-heading">
        <h2 className="text-2xl">{copy("erp134")}</h2>
        <div className="erp-actions">
          <Button
            variant="secondary"
            className={kind === "payments" ? "erp-selected" : undefined}
            aria-pressed={kind === "payments"}
            onClick={() => {
              setKind("payments");
              setPage(1);
            }}
          >
            {copy("erp135")}</Button>
          <Button
            variant="secondary"
            className={kind === "refunds" ? "erp-selected" : undefined}
            aria-pressed={kind === "refunds"}
            onClick={() => {
              setKind("refunds");
              setPage(1);
            }}
          >
            {copy("erp136")}</Button>
          <Button
            state={form.busy ? "loading" : "default"}
            onClick={() => {
              void form.run(async () => {
                const rows: unknown[][] = [
                  kind === "payments"
                    ? [copy("erp70"), copy("erp147"), copy("erp137"), copy("erp138"), copy("erp1")]
                    : [
                        copy("erp70"),
                        copy("erp139"),
                        copy("erp137"),
                        copy("erp140"),
                        copy("erp141"),
                        copy("erp1"),
                      ],
                ];
                for (let p = 1; ; p++) {
                  if (kind === "payments") {
                    const result = await adminApi.paymentJournal({
                      page: p,
                      limit: 100,
                    });
                    rows.push(
                      ...result.data.map((r) => [
                        r.order.orderCode,
                        r.sepayTxId,
                        r.amount,
                        r.content,
                        r.paidAt,
                      ]),
                    );
                    if (p * 100 >= (result.meta?.total ?? 0)) break;
                  } else {
                    const result = await adminApi.refundJournal({
                      page: p,
                      limit: 100,
                    });
                    rows.push(
                      ...result.data.map((r) => [
                        r.order.orderCode,
                        r.refundReferenceId,
                        r.amount,
                        r.reason,
                        r.pointsRevoked,
                        r.createdAt,
                      ]),
                    );
                    if (p * 100 >= (result.meta?.total ?? 0)) break;
                  }
                }
                saveFile(
                  new Blob(
                    [
                      "\uFEFF" +
                        rows.map((r) => r.map(csvCell).join(",")).join("\r\n"),
                    ],
                    { type: "text/csv;charset=utf-8" },
                  ),
                  `${kind}-toan-ky.csv`,
                );
              });
            }}
          >
            {copy("erp143")}{" "}{kind === "payments" ? copy("erp144") : copy("erp145")} CSV
          </Button>
        </div>
      </div>
      <ErpState error={form.error} />
      {kind === "payments" ? (
        <>
          <ErpState {...payments} />
          {payments.data && (
            <>
              <div className="erp-table-wrap">
                <table className="erp-table">
                  <thead>
                    <tr>
                      <th>{copy("erp70")}</th>
                      <th>{copy("erp147")}</th>
                      <th>{copy("erp137")}</th>
                      <th>{copy("erp1")}</th>
                      <th>{copy("erp148")}</th>
                    </tr>
                  </thead>
                  <tbody>
                    {payments.data.data.map((p) => (
                      <tr key={p.id}>
                        <td>{p.order.orderCode}</td>
                        <td>{p.sepayTxId}</td>
                        <td>{p.amount.toLocaleString(locale)}đ</td>
                        <td>
                          {new Date(p.paidAt).toLocaleString(locale, {
                            timeZone: "Asia/Ho_Chi_Minh",
                          })}
                        </td>
                        <td>
                          {p.content}

                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
                {!payments.data.data.length && (
                  <p className="erp-panel">{copy("erp150")}</p>
                )}
              </div>
              <Pager
                page={page}
                onPage={setPage}
                total={payments.data.meta?.total ?? 0}
              />
            </>
          )}
        </>
      ) : (
        <>
          <ErpState {...refunds} />
          {refunds.data && (
            <>
              <div className="erp-table-wrap">
                <table className="erp-table">
                  <thead>
                    <tr>
                      <th>{copy("erp70")}</th>
                      <th>{copy("erp151")}</th>
                      <th>{copy("erp152")}</th>
                      <th>{copy("erp141")}</th>
                      <th>{copy("erp140")}</th>
                      <th>{copy("erp1")}</th>
                    </tr>
                  </thead>
                  <tbody>
                    {refunds.data.data.map((r) => (
                      <tr key={r.id}>
                        <td>{r.order.orderCode}</td>
                        <td>{r.refundReferenceId}</td>
                        <td>{r.amount.toLocaleString(locale)}đ</td>
                        <td>{r.pointsRevoked}</td>
                        <td>{r.reason}</td>
                        <td>
                          {new Date(r.createdAt).toLocaleString(locale, {
                            timeZone: "Asia/Ho_Chi_Minh",
                          })}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
                {!refunds.data.data.length && (
                  <p className="erp-panel">{copy("erp153")}</p>
                )}
              </div>
              <Pager
                page={page}
                onPage={setPage}
                total={refunds.data.meta?.total ?? 0}
              />
            </>
          )}
        </>
      )}
    </section>
  );
}
