"use client";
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
      <ErpHeading title="Đối soát SEPay & Báo cáo">
        <Button
          disabled={!report.data}
          onClick={() => {
            const d = report.data!.data;
            const rows = [
              ["Chỉ số", "Giá trị"],
              ["Doanh thu thuần", d.netRevenue],
              ["Tiền ngân hàng ròng", d.netBankCash],
              ["Tổng đơn", d.totalOrders],
              ["Số đơn hoàn tiền", d.refundedOrders],
              ["Số đơn hủy", d.cancelledOrders],
              ["Tỷ lệ hoàn", d.refundRate],
              ["Tỷ lệ hủy", d.cancellationRate],
            ];
            saveFile(
              new Blob(["\uFEFF" + rows.map((r) => r.join(",")).join("\r\n")], {
                type: "text/csv;charset=utf-8",
              }),
              "bao-cao-toan-ky.csv",
            );
          }}
        >
          Xuất báo cáo toàn kỳ CSV
        </Button>
      </ErpHeading>
      <ErpState {...report} />
      {report.data && (
        <div className="erp-grid">
          <section className="erp-panel">
            <h2>Doanh thu thuần</h2>
            <p className="erp-money text-3xl">
              {report.data.data.netRevenue.toLocaleString("vi-VN")}đ
            </p>
            <p>Tiền hàng thực còn nhận, không gồm tiền chuyển thừa.</p>
          </section>
          <section className="erp-panel">
            <h2>Hoàn tiền / Hủy</h2>
            <p>
              {report.data.data.refundedOrders} đơn hoàn ·{" "}
              {(report.data.data.refundRate * 100).toFixed(2)}%
            </p>
            <p>
              {report.data.data.cancelledOrders} đơn hủy ·{" "}
              {(report.data.data.cancellationRate * 100).toFixed(2)}%
            </p>
            <p>
              Tiền ngân hàng ròng:{" "}
              {report.data.data.netBankCash.toLocaleString("vi-VN")}đ
            </p>
          </section>
        </div>
      )}
      <h2 className="text-2xl">UNMATCHED_PAYMENT · SEPay chưa khớp</h2>
      <ErpState {...list} />
      {list.data && (
        <>
          <div className="erp-table-wrap">
            <table className="erp-table">
              <thead>
                <tr>
                  <th>Giao dịch</th>
                  <th>Số tiền</th>
                  <th>Nội dung</th>
                  <th>Thời gian</th>
                  <th>Thao tác</th>
                </tr>
              </thead>
              <tbody>
                {list.data.data.map((p) => (
                  <tr key={p.id}>
                    <td>{p.sepayTxId}</td>
                    <td className="erp-money">
                      {p.amount.toLocaleString("vi-VN")}đ
                    </td>
                    <td>{p.content}</td>
                    <td>
                      {new Date(p.receivedAt).toLocaleString("vi-VN", {
                        timeZone: "Asia/Ho_Chi_Minh",
                      })}
                    </td>
                    <td>
                      <Button onClick={() => setSelected(p)}>
                        Gán tay vào đơn ↗
                      </Button>
                      <details>
                        <summary>Payload Webhook</summary>
                        <pre className="erp-details">
                          {JSON.stringify(p.rawPayload, null, 2)}
                        </pre>
                      </details>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
            {!list.data.data.length && (
              <p className="erp-panel">Không có giao dịch chưa khớp.</p>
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
          title={`Gán giao dịch ${selected.sepayTxId}`}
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
              {selected.amount.toLocaleString("vi-VN")}đ · {selected.content}
            </p>
            <Input label="Mã đơn cần gán" name="code" required />
            <Input label="Lý do đối soát · AuditLog" name="reason" required />
            <ErpState error={form.error} />
            <Button type="submit" state={form.busy ? "loading" : "default"}>
              Xác nhận gán vào đơn
            </Button>
          </form>
        </Modal>
      )}
      <section className="erp-panel">
        <h2>Nhật ký Webhook & đối soát</h2>
        <p>
          Payload của giao dịch chưa khớp nằm ở bảng trên; lịch sử can thiệp thủ
          công nằm trong Audit Log bên dưới.
        </p>
      </section>
      <FinancialJournal />
      <AuditLogTable />
    </>
  );
}
