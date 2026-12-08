"use client";
import { useEffect, useState } from "react";
import { useAccount } from "@/features/account/AppProviders";
import { useErpOrders, useAuthForm } from "./useErp";
import { staffApi } from "@/lib/api/staff.api";
import { adminApi } from "@/lib/api/admin.api";
import { OrderTable } from "@/components/admin/OrderTable";
import { ErpHeading, ErpState, Pager } from "@/components/admin/ErpUi";
import { Button } from "@/components/ui/Button";
import { Modal } from "@/components/ui/Modal";
import { Input } from "@/components/ui/Input";
import { useAdminResource } from "@/features/admin/useAdmin";
import { refundPointsPreview } from "@/features/admin/refundPreview";
import type { StaffOrder } from "@/types/support.types";
import type { OrderStatus } from "@/types/orders.types";
const statuses: OrderStatus[] = [
  "PENDING_PAYMENT",
  "PENDING_RECONCILE",
  "PAID",
  "CONFIRMED",
  "WAITING_RESTOCK",
  "PACKING",
  "SHIPPING",
  "COMPLETED",
  "CANCELLED_EXPIRED",
  "CANCELLED_BY_USER",
  "CANCELLED_BY_ADMIN",
  "REFUNDED",
];
export function OrdersPage({ compact = false }: { compact?: boolean }) {
  const [status, setStatus] = useState<OrderStatus>();
  const [q, setQ] = useState("");
  const [selected, setSelected] = useState<StaffOrder | null>(null);
  const { user } = useAccount();
  useEffect(() => {
    setQ(new URLSearchParams(window.location.search).get("q") ?? "");
  }, []);
  const resource = useErpOrders(status, q);
  const rows = resource.data?.data ?? [];
  // ADMIN list endpoint only supports status: search within the explicitly labeled current page.
  const filtered =
    user?.role === "ADMIN" && q
      ? rows.filter((o) =>
          `${o.orderCode} ${o.customerName} ${o.customerPhone}`
            .toLowerCase()
            .includes(q.toLowerCase()),
        )
      : rows;
  return (
    <>
      {!compact && <ErpHeading title="Đơn hàng & Logistics" />}
      <div className="erp-actions">
        <label>
          Trạng thái{" "}
          <select
            className="ww-input"
            value={status ?? ""}
            onChange={(e) => {
              setStatus((e.target.value as OrderStatus) || undefined);
              resource.setPage(1);
            }}
          >
            <option value="">Tất cả</option>
            {statuses.map((s) => (
              <option key={s}>{s}</option>
            ))}
          </select>
        </label>
        <label>
          {user?.role === "ADMIN"
            ? "Tìm trong trang hiện tại"
            : "Tìm mã đơn, tên, SĐT"}
          <input
            className="ww-input"
            value={q}
            onChange={(e) => {
              setQ(e.target.value);
              resource.setPage(1);
            }}
          />
        </label>
        <Button variant="secondary" onClick={resource.retry}>
          Làm mới
        </Button>
      </div>
      <ErpState {...resource} />
      {resource.data && (
        <>
          <OrderTable orders={filtered} onSelect={setSelected} />
          <Pager
            page={resource.page}
            total={resource.data.meta?.total ?? 0}
            onPage={resource.setPage}
          />
        </>
      )}
      {selected && (
        <OrderActions
          key={selected.id}
          order={selected}
          admin={user?.role === "ADMIN"}
          close={() => setSelected(null)}
          saved={() => {
            resource.retry();
            setSelected(null);
          }}
        />
      )}
    </>
  );
}
function OrderActions({
  order,
  admin,
  close,
  saved,
}: {
  order: StaffOrder;
  admin: boolean;
  close: () => void;
  saved: () => void;
}) {
  const form = useAuthForm();
  const [tracking, setTracking] = useState("");
  const [action, setAction] = useState("");
  const finance = useAdminResource(
    () => adminApi.orderFinance(order.id),
    `finance:${order.id}`,
    admin,
  );
  const [refundAmount, setRefundAmount] = useState("");
  const pointsPreview = finance.data
    ? refundPointsPreview(
        order.finalAmount,
        order.pointsUsed,
        finance.data.data,
        Number(refundAmount),
      )
    : null;
  const editable = [
    "PENDING_PAYMENT",
    "PENDING_RECONCILE",
    "PAID",
    "CONFIRMED",
    "WAITING_RESTOCK",
    "PACKING",
  ].includes(order.status);
  const execute = (work: () => Promise<unknown>) => {
    void form.run(async () => {
      await work();
      saved();
    });
  };
  return (
    <Modal
      open
      title={order.orderCode}
      onClose={() => {
        if (!form.busy) close();
      }}
    >
      <div className="erp-form">
        <p>
          {order.status} · {order.customerName} · {order.customerPhone}
        </p>
        <p>
          {[order.street, order.ward, order.district, order.province].join(
            ", ",
          )}
        </p>
        <ul>
          {order.items.map((item) => (
            <li key={item.id}>
              {item.productTitle} / {item.variantName} × {item.quantity} ·{" "}
              {item.unitPrice.toLocaleString("vi-VN")}đ
            </li>
          ))}
        </ul>
        <p>
          Tổng tiền hàng: {order.finalAmount.toLocaleString("vi-VN")}đ · Điểm đã
          dùng: {order.pointsUsed}
        </p>
        <ErpState error={form.error} />
        <div className="erp-actions">
          {!admin && (
            <>
              {order.status === "PAID" && (
                <Button
                  disabled={form.busy}
                  onClick={() => execute(() => staffApi.confirm(order.id))}
                >
                  Xác nhận đơn
                </Button>
              )}
              {["CONFIRMED", "WAITING_RESTOCK"].includes(order.status) && (
                <Button
                  disabled={form.busy}
                  onClick={() => execute(() => staffApi.pack(order.id))}
                >
                  Bắt đầu đóng gói
                </Button>
              )}
              {order.status === "PACKING" &&
                order.shippingMethod === "EXPRESS_HCM" && (
                  <Button
                    disabled={form.busy}
                    onClick={() => execute(() => staffApi.dispatch(order.id))}
                  >
                    Bàn giao hỏa tốc
                  </Button>
                )}
              {order.status === "SHIPPING" && (
                <Button
                  disabled={form.busy}
                  onClick={() => execute(() => staffApi.complete(order.id))}
                >
                  Xác nhận giao thành công
                </Button>
              )}
              {editable && (
                <Button
                  variant="secondary"
                  disabled={form.busy}
                  onClick={() => setAction("shipping")}
                >
                  Sửa hộ &lt; SHIPPING
                </Button>
              )}
              {order.hasOrderItem &&
                ["PAID", "CONFIRMED", "WAITING_RESTOCK", "PACKING"].includes(
                  order.status,
                ) && (
                  <Button variant="secondary" onClick={() => setAction("eta")}>
                    Báo trễ ETA
                  </Button>
                )}
            </>
          )}
          {admin && (
            <>
              {[
                "PENDING_PAYMENT",
                "PENDING_RECONCILE",
                "PAID",
                "CONFIRMED",
                "WAITING_RESTOCK",
              ].includes(order.status) && (
                <Button variant="secondary" onClick={() => setAction("cancel")}>
                  Duyệt hủy đơn
                </Button>
              )}
              {["PAID", "PARTIALLY_REFUNDED"].includes(order.paymentStatus) && (
                <Button variant="secondary" onClick={() => setAction("refund")}>
                  Ghi nhận hoàn tiền
                </Button>
              )}
            </>
          )}
        </div>
        {!admin &&
          order.status === "PACKING" &&
          order.shippingMethod === "SPX_STANDARD" && (
            <form
              className="erp-form"
              onSubmit={(e) => {
                e.preventDefault();
                execute(() =>
                  staffApi.tracking(order.id, { trackingCode: tracking }),
                );
              }}
            >
              <Input
                label="Mã vận đơn SPX"
                value={tracking}
                onChange={(e) => setTracking(e.target.value)}
                required
                maxLength={100}
              />
              {tracking && (
                <a
                  href={`https://spx.vn/track?trackingNumber=${encodeURIComponent(tracking)}`}
                  target="_blank"
                  rel="noreferrer"
                >
                  Xem trước link tracking ↗
                </a>
              )}
              <Button type="submit" state={form.busy ? "loading" : "default"}>
                Lưu SPX & gửi email
              </Button>
            </form>
          )}
        {action && (
          <form
            key={action}
            className="erp-form erp-panel"
            onSubmit={(e) => {
              e.preventDefault();
              const d = new FormData(e.currentTarget);
              const reason = String(d.get("reason")).trim();
              if (action === "shipping")
                execute(() =>
                  staffApi.shippingInfo(order.id, {
                    reason,
                    customerName: String(d.get("customerName")),
                    customerPhone: String(d.get("customerPhone")),
                    province: String(d.get("province")),
                    district: String(d.get("district")),
                    ward: String(d.get("ward")),
                    street: String(d.get("street")),
                  }),
                );
              if (action === "eta")
                execute(() =>
                  staffApi.delayEta(order.id, {
                    reason,
                    expectedEtaDate: String(d.get("date")),
                    expectedEtaText: String(d.get("eta")),
                  }),
                );
              if (action === "cancel")
                execute(() => adminApi.cancel(order.id, { reason }));
              if (action === "refund")
                execute(() =>
                  adminApi.refund(order.id, {
                    reason,
                    amount: Number(d.get("amount")),
                    refundReferenceId: String(d.get("reference")),
                  }),
                );
            }}
          >
            {action === "shipping" && (
              <>
                {(
                  [
                    "customerName",
                    "customerPhone",
                    "province",
                    "district",
                    "ward",
                    "street",
                  ] as const
                ).map((name, i) => (
                  <Input
                    key={name}
                    label={
                      [
                        "Tên người nhận",
                        "SĐT",
                        "Tỉnh / Thành",
                        "Quận / Huyện",
                        "Phường / Xã",
                        "Địa chỉ",
                      ][i]
                    }
                    name={name}
                    defaultValue={order[name]}
                    required
                  />
                ))}
              </>
            )}
            {action === "eta" && (
              <>
                <Input
                  label="Ngày dự kiến mới"
                  name="date"
                  type="date"
                  required
                />
                <Input label="ETA công khai" name="eta" required />
              </>
            )}
            {action === "refund" && (
              <>
                <p>
                  Ghi nhận khoản bạn đã chuyển qua ngân hàng, không tự chuyển
                  tiền. Nhập số tiền hoàn một phần hoặc toàn bộ phần thực nhận
                  còn lại.
                </p>
                <ErpState {...finance} />
                {finance.data && (
                  <>
                    <p>
                      Thực nhận:{" "}
                      {finance.data.data.actualPaid.toLocaleString("vi-VN")}đ ·
                      Đã hoàn:{" "}
                      {finance.data.data.totalRefunded.toLocaleString("vi-VN")}đ
                    </p>
                    <Button
                      variant="secondary"
                      onClick={() =>
                        setRefundAmount(
                          String(finance.data!.data.refundableAmount),
                        )
                      }
                    >
                      Hoàn toàn bộ phần còn lại
                    </Button>
                  </>
                )}
                <Input
                  label="Số tiền đã hoàn (VNĐ)"
                  name="amount"
                  type="number"
                  min={1}
                  max={finance.data?.data.refundableAmount}
                  step={1}
                  value={refundAmount}
                  onChange={(e) => setRefundAmount(e.target.value)}
                  required
                />
                {pointsPreview !== null && (
                  <p role="status">
                    Dự kiến trả thêm {pointsPreview} điểm đã dùng. Backend xác
                    nhận lại khi ghi nhận.
                  </p>
                )}
                <Input
                  label="Mã tham chiếu ngân hàng"
                  name="reference"
                  required
                />
                <p className="ww-muted">
                  Điểm đã dùng được trả theo tỷ lệ tiền hàng hoàn tích lũy; hoàn
                  toàn bộ trả hết phần còn lại. Tiền chuyển thừa không tạo quyền
                  hoàn điểm; điểm được tặng bị thu hồi tương ứng. Backend kiểm
                  tra số tiền và tính điểm thực tế.
                </p>
              </>
            )}
            <Input
              label="Lý do · ghi AuditLog"
              name="reason"
              required
              maxLength={1000}
            />
            <Button
              type="submit"
              state={form.busy ? "loading" : "default"}
              disabled={
                action === "refund" && (!finance.data || pointsPreview === null)
              }
            >
              Xác nhận lưu
            </Button>
            <Button
              variant="secondary"
              disabled={form.busy}
              onClick={() => setAction("")}
            >
              Bỏ qua
            </Button>
          </form>
        )}
        {admin && (
          <p className="ww-muted">
            Xác nhận đơn, sửa hộ và SPX thuộc tài khoản STAFF riêng.
          </p>
        )}
      </div>
    </Modal>
  );
}
