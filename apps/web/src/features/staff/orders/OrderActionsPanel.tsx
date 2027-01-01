"use client";
import { staffApi } from "@/lib/api/staff.api";
import { ErpState } from "@/components/admin/ErpUi";
import { Button } from "@/components/ui/Button";
import { Modal } from "@/components/ui/Modal";
import { Input } from "@/components/ui/Input";
import { requireTrimmed } from "@/lib/validation";
import type { StaffOrder } from "@/types/support.types";
import { useOrderActions } from "./useOrderActions";
import { OrderSummary } from "./OrderSummary";
import { OrderActionForm } from "./OrderActionForm";
export function OrderActions({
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
  const {
    copy,
    label,
    locale,
    form,
    tracking,
    setTracking,
    action,
    setAction,
    copiedField,
    trackingFormRef,
    copyText,
    fullAddress,
    existingTrackingUrl,
    finance,
    refundAmount,
    setRefundAmount,
    pointsPreview,
    editable,
    execute,
  } = useOrderActions({ order, admin, initialAction, close, saved });
  const timelineSteps = [
    { key: "created", label: copy("erpOrderTimelineCreated"), done: true },
    {
      key: "paid",
      label: copy("erpOrderTimelinePaid"),
      done: Boolean(order.paidAt) || ["PAID", "CONFIRMED", "WAITING_RESTOCK", "PACKING", "SHIPPING", "COMPLETED", "REFUNDED"].includes(order.status),
    },
    {
      key: "confirmed",
      label: copy("erpOrderTimelineConfirmed"),
      done: ["CONFIRMED", "WAITING_RESTOCK", "PACKING", "SHIPPING", "COMPLETED"].includes(order.status),
    },
    {
      key: "packing",
      label: copy("erpOrderTimelinePacking"),
      done: ["PACKING", "SHIPPING", "COMPLETED"].includes(order.status),
    },
    {
      key: "shipping",
      label: copy("erpOrderTimelineShipping"),
      done: ["SHIPPING", "COMPLETED"].includes(order.status),
    },
    {
      key: "completed",
      label: copy("erpOrderTimelineCompleted"),
      done: order.status === "COMPLETED",
    },
  ];
  return (
    <Modal
      variant="drawer"
      size="lg"
      open
      title={order.orderCode}
      onClose={() => {
        if (!form.busy) close();
      }}
    >
      <div className="erp-form">
        <OrderSummary
          order={order}
          copy={copy}
          label={label}
          locale={locale}
          tracking={tracking}
          copiedField={copiedField}
          copyText={copyText}
          fullAddress={fullAddress}
        />

        <ol className="erp-order-timeline" aria-label={copy("erpOrderTimelineTitle")}>
          {timelineSteps.map((step, idx) => {
            const isCurrent = step.done && !timelineSteps[idx + 1]?.done;
            return (
              <li
                key={step.key}
                className="erp-timeline-step"
                data-done={step.done ? "true" : undefined}
                data-current={isCurrent ? "true" : undefined}
              >
                <span className="erp-timeline-dot" aria-hidden="true" />
                <span>{step.label}</span>
              </li>
            );
          })}
        </ol>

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
                <span className="ww-muted">{copy("extraContact")}:</span> {order.extraContact}
              </p>
            )}
            {order.customerNote && (
              <p>
                <span className="ww-muted">{copy("note")}:</span> {order.customerNote}
              </p>
            )}
          </div>

          <div className="erp-panel erp-detail-box">
            <h3>{copy("erp72")}</h3>
            <p>
              <span className="ww-muted">{copy("shippingMethod")}:</span>{" "}
              {label(order.shippingMethod)}
            </p>
            {order.isFreeShipApplied && <p className="erp-money">{copy("erp77")}</p>}
            {order.expectedEtaText && (
              <p>
                <span className="ww-muted">{copy("erp170")}:</span> {order.expectedEtaText}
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
                {order.isFreeShipApplied ? copy("erpFreeShipShort") : label(order.shippingMethod)}
              </dd>
            </div>
            <div className="erp-summary-total">
              <dt>{copy("total")}</dt>
              <dd className="erp-money">{order.finalAmount.toLocaleString(locale)}đ</dd>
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
                  {copy("erp337")}
                </Button>
              )}
              {["CONFIRMED", "WAITING_RESTOCK"].includes(order.status) && (
                <Button disabled={form.busy} onClick={() => execute(() => staffApi.pack(order.id))}>
                  {copy("erp338")}
                </Button>
              )}
              {order.status === "PACKING" && order.shippingMethod === "EXPRESS_HCM" && (
                <Button
                  disabled={form.busy}
                  onClick={() => execute(() => staffApi.dispatch(order.id))}
                >
                  {copy("erp339")}
                </Button>
              )}
              {order.status === "SHIPPING" && (
                <Button
                  disabled={form.busy}
                  onClick={() => execute(() => staffApi.complete(order.id))}
                >
                  {copy("erp340")}
                </Button>
              )}
              {editable && (
                <Button
                  variant="secondary"
                  disabled={form.busy}
                  onClick={() => setAction("shipping")}
                >
                  {copy("erp341")}
                </Button>
              )}
              {order.hasOrderItem &&
                ["PAID", "CONFIRMED", "WAITING_RESTOCK", "PACKING"].includes(order.status) && (
                  <Button variant="secondary" onClick={() => setAction("eta")}>
                    {copy("erp342")}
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
                  {copy("erp343")}
                </Button>
              )}
              {["PAID", "PARTIALLY_REFUNDED"].includes(order.paymentStatus) && (
                <Button variant="secondary" onClick={() => setAction("refund")}>
                  {copy("erp344")}
                </Button>
              )}
            </>
          )}
        </div>
        {!admin && order.status === "PACKING" && order.shippingMethod === "SPX_STANDARD" && (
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
                {copy("erp346")}
              </a>
            )}
            <Button type="submit" state={form.busy ? "loading" : "default"}>
              {copy("erp347")}
            </Button>
          </form>
        )}
        {action && (
          <OrderActionForm
            order={order}
            copy={copy}
            label={label}
            locale={locale}
            form={form}
            action={action}
            setAction={setAction}
            finance={finance}
            refundAmount={refundAmount}
            setRefundAmount={setRefundAmount}
            pointsPreview={pointsPreview}
            execute={execute}
          />
        )}
        {admin && <p className="ww-muted">{copy("erp367")}</p>}
      </div>
    </Modal>
  );
}
