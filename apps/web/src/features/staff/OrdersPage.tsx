"use client";
import { useLocale } from "@/features/account/AppProviders";
import { useEffect, useRef, useState } from "react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { Check, Copy } from "lucide-react";
import { useAccount } from "@/features/account/AppProviders";
import { copyToClipboard, emitToast } from "@/lib/toast";
import { useErpOrders, useAuthForm } from "./useErp";
import { staffApi } from "@/lib/api/staff.api";
import { adminApi } from "@/lib/api/admin.api";
import {
  OrderTable,
  type OrderQuickActionKind,
} from "@/components/admin/OrderTable";
import {
  ErpHeading,
  ErpState,
  Pager,
  StatusBadge,
  orderStatusTone,
  paymentStatusTone,
  saveFile,
} from "@/components/admin/ErpUi";
import { Button } from "@/components/ui/Button";
import { Modal } from "@/components/ui/Modal";
import { Input } from "@/components/ui/Input";
import { BoneSkeleton } from "@/components/ui/BoneSkeleton";
import { ErpTableFixture } from "@/components/ui/SkeletonFixtures";
import { useAdminResource } from "@/features/admin/useAdmin";
import { refundPointsPreview } from "@/features/admin/refundPreview";
import { PHONE_PATTERN, failValidation, isHcmProvince, isValidPhone, requireTrimmed, todayVn } from "@/lib/validation";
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
export function OrdersPage() {
  const { t: copy, label } = useLocale();
  const params = useSearchParams();
  const router = useRouter();
  const path = usePathname();
  const statusParam = params.get("status");
  const status =
    statusParam && statuses.includes(statusParam as OrderStatus)
      ? (statusParam as OrderStatus)
      : undefined;
  const q = params.get("q") ?? "";
  const overdueEta = params.get("overdueEta") === "true";
  const from = params.get("from") ?? "";
  const to = params.get("to") ?? "";
  const [selected, setSelected] = useState<{
    order: StaffOrder;
    initialAction?: "" | "refund" | "tracking";
  } | null>(null);
  const [busyOrderId, setBusyOrderId] = useState<string | null>(null);
  const [highlightedOrderId, setHighlightedOrderId] = useState<string | null>(null);
  const [selectedIds, setSelectedIds] = useState<Set<string>>(() => new Set());
  const [exporting, setExporting] = useState(false);
  const flashRow = (orderId: string) => {
    setHighlightedOrderId(orderId);
    window.setTimeout(() => setHighlightedOrderId((prev) => (prev === orderId ? null : prev)), 1500);
  };
  const quickForm = useAuthForm();
  const { user } = useAccount();
  const admin = user?.role === "ADMIN";
  const resource = useErpOrders(status, q, { overdueEta, from, to });
  const rows = resource.data?.data ?? [];
  const counts = resource.data?.counts;
  const updateParams = (patch: Record<string, string | null>) => {
    const next = new URLSearchParams(params.toString());
    for (const [k, v] of Object.entries(patch)) {
      if (v) next.set(k, v);
      else next.delete(k);
    }
    const qs = next.toString();
    router.replace(qs ? `${path}?${qs}` : path, { scroll: false });
    resource.setPage(1);
    setSelectedIds(new Set());
  };
  const paidRows = rows.filter((o) => o.status === "PAID");
  const toggleSelect = (orderId: string) => {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (next.has(orderId)) next.delete(orderId);
      else next.add(orderId);
      return next;
    });
  };
  const toggleSelectAll = () => {
    const allSelected = paidRows.length > 0 && paidRows.every((o) => selectedIds.has(o.id));
    setSelectedIds(allSelected ? new Set() : new Set(paidRows.map((o) => o.id)));
  };
  const handleBulkConfirm = () => {
    const ids = [...selectedIds];
    if (!ids.length) return;
    void quickForm.run(async () => {
      const res = (await staffApi.bulkConfirm(ids)).data;
      setSelectedIds(new Set());
      resource.retry();
      const skipPart = res.skipped.length ? copy("erpBulkConfirmSkipped").replace("{n}", String(res.skipped.length)) : "";
      emitToast({
        message: copy("erpBulkConfirmDone").replace("{ok}", String(res.confirmedIds.length)).replace("{skip}", skipPart),
        tone: "celestial",
      });
    });
  };
  const handleExportCsv = () => {
    setExporting(true);
    const query = { status, q: q || undefined, overdueEta: overdueEta || undefined, from: from || undefined, to: to || undefined };
    void (admin ? adminApi.exportOrders(query) : staffApi.exportOrders(query))
      .then((blob) => {
        saveFile(blob, "whispering-orders.csv");
        emitToast({ message: copy("erpToastExported"), tone: "celestial" });
      })
      .catch((err) => {
        void quickForm.run(async () => {
          throw err;
        });
      })
      .finally(() => setExporting(false));
  };
  const savedViews = [
    { key: "all", label: copy("erpSavedAll"), count: counts?.all, active: !status && !overdueEta, onClick: () => updateParams({ status: null, overdueEta: null }) },
    { key: "PAID", label: copy("erpSavedPaid"), count: counts?.PAID, active: status === "PAID" && !overdueEta, onClick: () => updateParams({ status: "PAID", overdueEta: null }) },
    { key: "WAITING_RESTOCK", label: copy("erpSavedRestock"), count: counts?.WAITING_RESTOCK, active: status === "WAITING_RESTOCK" && !overdueEta, onClick: () => updateParams({ status: "WAITING_RESTOCK", overdueEta: null }) },
    { key: "PACKING", label: copy("erpSavedPacking"), count: counts?.PACKING, active: status === "PACKING" && !overdueEta, onClick: () => updateParams({ status: "PACKING", overdueEta: null }) },
    { key: "overdue", label: copy("erpSavedOverdue"), count: counts?.overdueEta, active: overdueEta, onClick: () => updateParams({ status: null, overdueEta: "true" }) },
    { key: "PENDING_RECONCILE", label: copy("erpSavedReconcile"), count: counts?.PENDING_RECONCILE, active: status === "PENDING_RECONCILE" && !overdueEta, onClick: () => updateParams({ status: "PENDING_RECONCILE", overdueEta: null }) },
  ];
  const handleQuickAction = (order: StaffOrder, kind: OrderQuickActionKind) => {
    if (kind === "refund") {
      setSelected({ order, initialAction: "refund" });
      return;
    }
    if (kind === "tracking") {
      setSelected({ order, initialAction: "tracking" });
      return;
    }
    setBusyOrderId(order.id);
    void quickForm
      .run(async () => {
        if (kind === "confirm") await staffApi.confirm(order.id);
        else if (kind === "pack") await staffApi.pack(order.id);
        else if (kind === "dispatch") await staffApi.dispatch(order.id);
        else if (kind === "complete") await staffApi.complete(order.id);
        resource.retry();
        flashRow(order.id);
        emitToast({ message: `${copy("erpToastOrderUpdated")} (${order.orderCode})`, tone: "celestial" });
      })
      .finally(() => setBusyOrderId(null));
  };
  return (
    <>
      <ErpHeading title={copy("erp331")}>
        <Button variant="secondary" state={exporting ? "loading" : "default"} onClick={handleExportCsv}>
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
            {typeof view.count === "number" && <span className="erp-tab-count tabular-nums">{view.count}</span>}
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
              <option key={s} value={s}>{label(s)}</option>
            ))}
          </select>
        </label>
        <label>
          {copy("erp29")}
          <input
            className="ww-input"
            placeholder={copy("erp30")}
            maxLength={255}
            value={q}
            onChange={(e) => updateParams({ q: e.target.value || null })}
          />
        </label>
        <label>
          {copy("erpDateFrom")}
          <input
            type="date"
            className="ww-input"
            value={from}
            max={to || undefined}
            onChange={(e) => updateParams({ from: e.target.value || null })}
          />
        </label>
        <label>
          {copy("erpDateTo")}
          <input
            type="date"
            className="ww-input"
            value={to}
            min={from || undefined}
            onChange={(e) => updateParams({ to: e.target.value || null })}
          />
        </label>
        <Button variant="secondary" onClick={resource.retry}>
          {copy("erp334")}
        </Button>
      </div>
      {!admin && selectedIds.size > 0 && (
        <div className="erp-panel erp-bulk-bar" role="region" aria-label={copy("erpBulkConfirmBtn")}>
          <span className="tabular-nums">{copy("erpBulkSelected").replace("{n}", String(selectedIds.size))}</span>
          <div className="erp-actions">
            <Button state={quickForm.busy ? "loading" : "default"} onClick={handleBulkConfirm}>
              {copy("erpBulkConfirmBtn")}
            </Button>
            <Button variant="secondary" disabled={quickForm.busy} onClick={() => setSelectedIds(new Set())}>
              {copy("close")}
            </Button>
          </div>
        </div>
      )}
      <ErpState error={quickForm.error} />
      <ErpState error={resource.error} retry={resource.retry} />
      <div className="ww-soft-refresh" data-fetching={resource.fetching ? "true" : undefined}>
        {resource.fetching && <span className="ww-refresh-bar" aria-hidden="true" />}
        <div className="ww-soft-refresh-body">
          <BoneSkeleton
            name="erp-orders-table"
            surface="erp"
            loading={resource.loading}
            fixture={<ErpTableFixture cols={6} rows={6} />}
          >
            {resource.data && (
              <>
                <OrderTable
                  orders={rows}
                  admin={admin}
                  busyOrderId={busyOrderId}
                  highlightedOrderId={highlightedOrderId}
                  selectedIds={selectedIds}
                  onToggleSelect={!admin ? toggleSelect : undefined}
                  onToggleSelectAll={!admin ? toggleSelectAll : undefined}
                  onSelect={(order) => setSelected({ order })}
                  onQuickAction={handleQuickAction}
                />
                <Pager
                  page={resource.page}
                  total={resource.data.meta?.total ?? 0}
                  onPage={resource.setPage}
                />
              </>
            )}
          </BoneSkeleton>
        </div>
      </div>
      {selected && (
        <OrderActions
          key={`${selected.order.id}:${selected.initialAction ?? ""}`}
          order={selected.order}
          admin={admin}
          initialAction={selected.initialAction}
          close={() => setSelected(null)}
          saved={() => {
            const savedOrder = selected.order;
            resource.retry();
            setSelected(null);
            flashRow(savedOrder.id);
            emitToast({ message: `${copy("erpToastOrderUpdated")} (${savedOrder.orderCode})`, tone: "celestial" });
          }}
        />
      )}
    </>
  );
}
function OrderActions({
  order,
  admin,
  initialAction = "",
  close,
  saved,
}: {
  order: StaffOrder;
  admin: boolean;
  initialAction?: "" | "refund" | "tracking";
  close: () => void;
  saved: () => void;
}) {
  const { t: copy, label, locale } = useLocale();
  const form = useAuthForm();
  const [tracking, setTracking] = useState(order.trackingCode ?? "");
  const [action, setAction] = useState(
    initialAction === "refund" ? "refund" : "",
  );
  const [copiedField, setCopiedField] = useState<string | null>(null);
  const trackingFormRef = useRef<HTMLFormElement>(null);
  useEffect(() => {
    if (initialAction === "tracking") {
      trackingFormRef.current?.querySelector("input")?.focus();
    }
  }, [initialAction]);
  const copyText = (field: string, value: string) => {
    const finish = () => {
      setCopiedField(field);
      emitToast({ message: `${copy("erpCopied")}: ${value}`, tone: "celestial", durationMs: 2200 });
      setTimeout(
        () => setCopiedField((prev) => (prev === field ? null : prev)),
        2000,
      );
    };
    void copyToClipboard(value).then(finish, finish);
  };
  const fullAddress = [
    order.street,
    order.ward,
    order.district,
    order.province,
  ]
    .filter(Boolean)
    .join(", ");
  const existingTrackingUrl =
    order.trackingUrl ??
    (order.trackingCode
      ? `https://spx.vn/track?trackingNumber=${encodeURIComponent(order.trackingCode)}`
      : null);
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
      size="lg"
      open
      title={order.orderCode}
      onClose={() => {
        if (!form.busy) close();
      }}
    >
      <div className="erp-form">
        <div className="erp-order-meta">
          <div className="erp-actions">
            <StatusBadge tone={orderStatusTone(order.status)}>
              {label(order.status)}
            </StatusBadge>
            <StatusBadge tone={paymentStatusTone(order.paymentStatus)}>
              {label(order.paymentStatus)}
            </StatusBadge>
            <span className="ww-muted">
              {new Date(order.createdAt).toLocaleString(locale, {
                timeZone: "Asia/Ho_Chi_Minh",
              })}
            </span>
          </div>
          <div className="erp-actions">
            <Button
              type="button"
              variant="secondary"
              data-copied={copiedField === "code" ? "true" : undefined}
              onClick={() => copyText("code", order.orderCode)}
            >
              {copiedField === "code" ? <Check size={14} aria-hidden="true" /> : <Copy size={14} aria-hidden="true" />}
              <span>{copiedField === "code" ? copy("erpCopied") : copy("erpCopyOrderCode")}</span>
            </Button>
            <Button
              type="button"
              variant="secondary"
              data-copied={copiedField === "phone" ? "true" : undefined}
              onClick={() => copyText("phone", order.customerPhone)}
            >
              {copiedField === "phone" ? <Check size={14} aria-hidden="true" /> : <Copy size={14} aria-hidden="true" />}
              <span>{copiedField === "phone" ? copy("erpCopied") : copy("erpCopyPhone")}</span>
            </Button>
            <Button
              type="button"
              variant="secondary"
              data-copied={copiedField === "address" ? "true" : undefined}
              onClick={() => copyText("address", fullAddress)}
            >
              {copiedField === "address" ? <Check size={14} aria-hidden="true" /> : <Copy size={14} aria-hidden="true" />}
              <span>{copiedField === "address" ? copy("erpCopied") : copy("erpCopyAddress")}</span>
            </Button>
            {order.trackingCode && (
              <Button
                type="button"
                variant="secondary"
                data-copied={copiedField === "tracking" ? "true" : undefined}
                onClick={() => copyText("tracking", order.trackingCode!)}
              >
                {copiedField === "tracking" ? <Check size={14} aria-hidden="true" /> : <Copy size={14} aria-hidden="true" />}
                <span>{copiedField === "tracking" ? copy("erpCopied") : copy("erpCopyTracking")}</span>
              </Button>
            )}
          </div>
          {copiedField && (
            <span className="sr-only" role="status">
              {copy("erpCopied")}
            </span>
          )}
        </div>

        <div className="erp-grid">
          <div className="erp-panel erp-detail-box">
            <h3>{copy("erp71")}</h3>
            <p>
              <strong>{order.customerName}</strong> · {order.customerPhone}
            </p>
            {order.customerEmail && <p className="ww-muted">{order.customerEmail}</p>}
            <p>{fullAddress}</p>
            {order.extraContact && (
              <p>
                <span className="ww-muted">{copy("extraContact")}:</span>{" "}
                {order.extraContact}
              </p>
            )}
            {order.customerNote && (
              <p>
                <span className="ww-muted">{copy("note")}:</span>{" "}
                {order.customerNote}
              </p>
            )}
          </div>

          <div className="erp-panel erp-detail-box">
            <h3>{copy("erp72")}</h3>
            <p>
              <span className="ww-muted">{copy("shippingMethod")}:</span>{" "}
              {label(order.shippingMethod)}
            </p>
            {order.isFreeShipApplied && (
              <p className="erp-money">{copy("erp77")}</p>
            )}
            {order.expectedEtaText && (
              <p>
                <span className="ww-muted">{copy("erp170")}:</span>{" "}
                {order.expectedEtaText}
              </p>
            )}
            {order.trackingCode && (
              <p>
                <span className="ww-muted">{copy("erp345")}:</span>{" "}
                <strong>{order.trackingCode}</strong>{" "}
                {existingTrackingUrl && (
                  <a
                    className="ww-text-link"
                    href={existingTrackingUrl}
                    target="_blank"
                    rel="noreferrer"
                  >
                    {copy("erp346")}
                  </a>
                )}
              </p>
            )}
          </div>
        </div>

        <div className="erp-panel erp-detail-box">
          <h3>{copy("erpOrderItemsTitle")}</h3>
          <ul className="erp-alert-list">
            {order.items.map((item) => (
              <li key={item.id}>
                <div className="erp-alert-item-main">
                  <strong>{item.productTitle}</strong>
                  <span className="ww-muted">
                    {item.variantName} × {item.quantity}
                  </span>
                </div>
                <span className="erp-money">
                  {(item.unitPrice * item.quantity).toLocaleString(locale)}đ
                </span>
              </li>
            ))}
          </ul>
          <dl className="erp-summary-list">
            <div>
              <dt>{copy("subtotal")}</dt>
              <dd>{(order.subtotal ?? order.finalAmount).toLocaleString(locale)}đ</dd>
            </div>
            <div>
              <dt>
                {copy("discount")}
                {order.discountSource ? ` (${label(order.discountSource)})` : ""}
              </dt>
              <dd>-{(order.discountAmount ?? 0).toLocaleString(locale)}đ</dd>
            </div>
            <div>
              <dt>{copy("pointsUsed")}</dt>
              <dd>{order.pointsUsed}</dd>
            </div>
            <div>
              <dt>{copy("shippingMethod")}</dt>
              <dd>
                {order.isFreeShipApplied
                  ? copy("erpFreeShipShort")
                  : label(order.shippingMethod)}
              </dd>
            </div>
            <div className="erp-summary-total">
              <dt>{copy("total")}</dt>
              <dd className="erp-money">
                {order.finalAmount.toLocaleString(locale)}đ
              </dd>
            </div>
          </dl>
        </div>
        <ErpState error={form.error} />
        <div className="erp-actions">
          {!admin && (
            <>
              {order.status === "PAID" && (
                <Button
                  disabled={form.busy}
                  onClick={() => execute(() => staffApi.confirm(order.id))}
                >
                  {copy("erp337")}</Button>
              )}
              {["CONFIRMED", "WAITING_RESTOCK"].includes(order.status) && (
                <Button
                  disabled={form.busy}
                  onClick={() => execute(() => staffApi.pack(order.id))}
                >
                  {copy("erp338")}</Button>
              )}
              {order.status === "PACKING" &&
                order.shippingMethod === "EXPRESS_HCM" && (
                  <Button
                    disabled={form.busy}
                    onClick={() => execute(() => staffApi.dispatch(order.id))}
                  >
                    {copy("erp339")}</Button>
                )}
              {order.status === "SHIPPING" && (
                <Button
                  disabled={form.busy}
                  onClick={() => execute(() => staffApi.complete(order.id))}
                >
                  {copy("erp340")}</Button>
              )}
              {editable && (
                <Button
                  variant="secondary"
                  disabled={form.busy}
                  onClick={() => setAction("shipping")}
                >
                  {copy("erp341")}</Button>
              )}
              {order.hasOrderItem &&
                ["PAID", "CONFIRMED", "WAITING_RESTOCK", "PACKING"].includes(
                  order.status,
                ) && (
                  <Button variant="secondary" onClick={() => setAction("eta")}>
                    {copy("erp342")}</Button>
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
                  {copy("erp343")}</Button>
              )}
              {["PAID", "PARTIALLY_REFUNDED"].includes(order.paymentStatus) && (
                <Button variant="secondary" onClick={() => setAction("refund")}>
                  {copy("erp344")}</Button>
              )}
            </>
          )}
        </div>
        {!admin &&
          order.status === "PACKING" &&
          order.shippingMethod === "SPX_STANDARD" && (
            <form
              ref={trackingFormRef}
              className="erp-form"
              onSubmit={(e) => {
                e.preventDefault();
                execute(async () => {
                  const trackingCode = requireTrimmed(tracking, "Vui lòng nhập mã vận đơn SPX.", 100);
                  await staffApi.tracking(order.id, { trackingCode });
                });
              }}
            >
              <Input
                label={copy("erp345")}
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
                  {copy("erp346")}</a>
              )}
              <Button type="submit" state={form.busy ? "loading" : "default"}>
                {copy("erp347")}</Button>
            </form>
          )}
        {action && (
          <form
            key={action}
            className="erp-form erp-panel"
            onSubmit={(e) => {
              e.preventDefault();
              const d = new FormData(e.currentTarget);
              if (action === "shipping")
                execute(async () => {
                  const reason = requireTrimmed(d.get("reason"), "Vui lòng nhập lý do chỉnh sửa.", 1000);
                  const customerName = requireTrimmed(d.get("customerName"), "Vui lòng nhập tên người nhận.", 255);
                  const customerPhone = requireTrimmed(d.get("customerPhone"), "Vui lòng nhập số điện thoại nhận hàng.", 10);
                  if (!isValidPhone(customerPhone)) failValidation("Số điện thoại VN phải gồm 10 số (03/05/07/08/09).");
                  const province = requireTrimmed(d.get("province"), "Vui lòng nhập tỉnh/thành phố.", 255);
                  if (order.shippingMethod === "EXPRESS_HCM" && !isHcmProvince(province)) failValidation("Hỏa tốc chỉ áp dụng tại TP. Hồ Chí Minh.");
                  const district = requireTrimmed(d.get("district"), "Vui lòng nhập quận/huyện.", 255);
                  const ward = requireTrimmed(d.get("ward"), "Vui lòng nhập phường/xã.", 255);
                  const street = requireTrimmed(d.get("street"), "Vui lòng nhập địa chỉ đường.", 255);
                  await staffApi.shippingInfo(order.id, {
                    reason,
                    customerName,
                    customerPhone,
                    province,
                    district,
                    ward,
                    street,
                  });
                });
              if (action === "eta")
                execute(async () => {
                  const reason = requireTrimmed(d.get("reason"), "Vui lòng nhập lý do trễ hàng.", 1000);
                  const expectedEtaDate = requireTrimmed(d.get("date"), "Vui lòng chọn ngày giao dự kiến mới.");
                  if (expectedEtaDate < todayVn()) failValidation("Ngày giao dự kiến mới không được ở quá khứ.");
                  const expectedEtaText = requireTrimmed(d.get("eta"), "Vui lòng nhập mô tả thời gian giao dự kiến.", 255);
                  await staffApi.delayEta(order.id, {
                    reason,
                    expectedEtaDate,
                    expectedEtaText,
                  });
                });
              if (action === "cancel")
                execute(async () => {
                  const reason = requireTrimmed(d.get("reason"), "Vui lòng nhập lý do hủy đơn.", 1000);
                  await adminApi.cancel(order.id, { reason });
                });
              if (action === "refund")
                execute(async () => {
                  const reason = requireTrimmed(d.get("reason"), "Vui lòng nhập lý do hoàn tiền.", 1000);
                  const amount = Number(d.get("amount"));
                  const maxRefund = finance.data?.data.refundableAmount ?? 0;
                  if (!Number.isInteger(amount) || amount < 1 || amount > maxRefund) failValidation(`Số tiền hoàn phải là số nguyên từ 1 đến ${maxRefund.toLocaleString(locale)}đ.`);
                  const refundReferenceId = requireTrimmed(d.get("reference"), "Vui lòng nhập mã tham chiếu hoàn tiền.", 255);
                  await adminApi.refund(order.id, {
                    reason,
                    amount,
                    refundReferenceId,
                  });
                });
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
                        copy("erp348"),
                        copy("erp97"),
                        copy("erp349"),
                        copy("erp350"),
                        copy("erp351"),
                        copy("erp352"),
                      ][i]
                    }
                    name={name}
                    defaultValue={order[name]}
                    maxLength={name === "customerPhone" ? 10 : 255}
                    {...(name === "customerPhone" ? { type: "tel", pattern: PHONE_PATTERN } : {})}
                    required
                  />
                ))}
              </>
            )}
            {action === "eta" && (
              <>
                <Input
                  label={copy("erp353")}
                  name="date"
                  type="date"
                  min={todayVn()}
                  required
                />
                <Input label={copy("erp354")} name="eta" maxLength={255} required />
              </>
            )}
            {action === "refund" && (
              <>
                <p>
                  {copy("erp355")}</p>
                <ErpState {...finance} />
                {finance.data && (
                  <>
                    <p>
                      {copy("erp356")}{" "}{" "}
                      {finance.data.data.actualPaid.toLocaleString(locale)}{copy("erp357")}{" "}{" "}
                      {finance.data.data.totalRefunded.toLocaleString(locale)}đ
                    </p>
                    <Button
                      variant="secondary"
                      onClick={() =>
                        setRefundAmount(
                          String(finance.data!.data.refundableAmount),
                        )
                      }
                    >
                      {copy("erp358")}</Button>
                  </>
                )}
                <Input
                  label={copy("erp359")}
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
                    {copy("erp360")}{" "}{pointsPreview} {copy("erp361")}</p>
                )}
                <Input
                  label={copy("erp362")}
                  name="reference"
                  maxLength={255}
                  required
                />
                <p className="ww-muted">
                  {copy("erp363")}</p>
              </>
            )}
            <Input
              label={copy("erp364")}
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
              {copy("erp365")}</Button>
            <Button
              variant="secondary"
              disabled={form.busy}
              onClick={() => setAction("")}
            >
              {copy("erp366")}</Button>
          </form>
        )}
        {admin && (
          <p className="ww-muted">
            {copy("erp367")}</p>
        )}
      </div>
    </Modal>
  );
}
