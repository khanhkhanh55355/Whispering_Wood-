"use client";
import { useState } from "react";
import { adminApi } from "@/lib/api/admin.api";
import { useAdminResource } from "./useAdmin";
import { useAuthForm } from "@/features/staff/useErp";
import { Button } from "@/components/ui/Button";
import { ErpState, Pager, saveFile } from "@/components/admin/ErpUi";
function csvCell(value: unknown) {
  const text = String(value ?? "");
  return (
    '"' +
    (/^[=+\-@\t\r]/.test(text) ? "'" : "") +
    text.replaceAll('"', '""') +
    '"'
  );
}
export function FinancialJournal() {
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
        <h2 className="text-2xl">Nhật ký SEPay & Hoàn tiền</h2>
        <div className="erp-actions">
          <Button
            variant="secondary"
            onClick={() => {
              setKind("payments");
              setPage(1);
            }}
          >
            Webhook đã khớp
          </Button>
          <Button
            variant="secondary"
            onClick={() => {
              setKind("refunds");
              setPage(1);
            }}
          >
            Giao dịch hoàn tiền
          </Button>
          <Button
            state={form.busy ? "loading" : "default"}
            onClick={() => {
              void form.run(async () => {
                const rows: unknown[][] = [
                  kind === "payments"
                    ? ["Mã đơn", "SEPay ID", "VNĐ", "Nội dung", "Thời gian"]
                    : [
                        "Mã đơn",
                        "Mã hoàn",
                        "VNĐ",
                        "Lý do",
                        "Điểm thu hồi",
                        "Thời gian",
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
            Xuất toàn bộ {kind === "payments" ? "thu tiền" : "hoàn tiền"} CSV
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
                      <th>Mã đơn</th>
                      <th>SEPay ID</th>
                      <th>VNĐ</th>
                      <th>Thời gian</th>
                      <th>Webhook</th>
                    </tr>
                  </thead>
                  <tbody>
                    {payments.data.data.map((p) => (
                      <tr key={p.id}>
                        <td>{p.order.orderCode}</td>
                        <td>{p.sepayTxId}</td>
                        <td>{p.amount.toLocaleString("vi-VN")}đ</td>
                        <td>
                          {new Date(p.paidAt).toLocaleString("vi-VN", {
                            timeZone: "Asia/Ho_Chi_Minh",
                          })}
                        </td>
                        <td>
                          {p.content}
                          <details>
                            <summary>Payload</summary>
                            <pre className="erp-details">
                              {JSON.stringify(p.rawPayload, null, 2)}
                            </pre>
                          </details>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
                {!payments.data.data.length && (
                  <p className="erp-panel">Chưa có giao dịch.</p>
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
                      <th>Mã đơn</th>
                      <th>Mã ngân hàng</th>
                      <th>VNĐ hoàn</th>
                      <th>Điểm thu hồi</th>
                      <th>Lý do</th>
                      <th>Thời gian</th>
                    </tr>
                  </thead>
                  <tbody>
                    {refunds.data.data.map((r) => (
                      <tr key={r.id}>
                        <td>{r.order.orderCode}</td>
                        <td>{r.refundReferenceId}</td>
                        <td>{r.amount.toLocaleString("vi-VN")}đ</td>
                        <td>{r.pointsRevoked}</td>
                        <td>{r.reason}</td>
                        <td>
                          {new Date(r.createdAt).toLocaleString("vi-VN", {
                            timeZone: "Asia/Ho_Chi_Minh",
                          })}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
                {!refunds.data.data.length && (
                  <p className="erp-panel">Chưa có giao dịch hoàn tiền.</p>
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
