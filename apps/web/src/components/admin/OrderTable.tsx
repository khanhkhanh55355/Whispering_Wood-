"use client";
import type { MouseEvent } from "react";
import { ChevronRight, StickyNote } from "lucide-react";
import { useLocale } from "@/features/account/AppProviders";
import { formatDate } from "@/lib/format";
import { Button } from "@/components/ui/Button";
import { StatusBadge, orderStatusTone, paymentStatusTone } from "./ErpUi";
import type { StaffOrder } from "@/types/support.types";

const INTERACTIVE_SELECTOR = "a, button, input, select, textarea, label, [role='button']";

function isInteractiveTarget(target: EventTarget | null) {
  return target instanceof Element && Boolean(target.closest(INTERACTIVE_SELECTOR));
}

export type OrderQuickActionKind =
  | "confirm"
  | "pack"
  | "tracking"
  | "dispatch"
  | "complete"
  | "refund";

type OrderQuickLabelKey =
  | "erpQuickConfirm"
  | "erpQuickPack"
  | "erpQuickSpx"
  | "erpQuickDispatch"
  | "erpQuickComplete"
  | "erpQuickRefund";

function resolvePrimaryAction(
  order: StaffOrder,
  admin: boolean,
): { kind: OrderQuickActionKind; labelKey: OrderQuickLabelKey } | null {
  if (admin) {
    if (["PAID", "PARTIALLY_REFUNDED"].includes(order.paymentStatus)) {
      return { kind: "refund", labelKey: "erpQuickRefund" };
    }
    return null;
  }
  if (order.status === "PAID") {
    return { kind: "confirm", labelKey: "erpQuickConfirm" };
  }
  if (["CONFIRMED", "WAITING_RESTOCK"].includes(order.status)) {
    return { kind: "pack", labelKey: "erpQuickPack" };
  }
  if (order.status === "PACKING") {
    return order.shippingMethod === "SPX_STANDARD"
      ? { kind: "tracking", labelKey: "erpQuickSpx" }
      : { kind: "dispatch", labelKey: "erpQuickDispatch" };
  }
  if (order.status === "SHIPPING") {
    return { kind: "complete", labelKey: "erpQuickComplete" };
  }
  return null;
}

export function OrderTable({
  orders,
  admin = false,
  busyOrderId = null,
  highlightedOrderId = null,
  selectedIds,
  onToggleSelect,
  onToggleSelectAll,
  onSelect,
  onQuickAction,
}: {
  orders: StaffOrder[];
  admin?: boolean;
  busyOrderId?: string | null;
  highlightedOrderId?: string | null;
  selectedIds?: Set<string>;
  onToggleSelect?: (orderId: string) => void;
  onToggleSelectAll?: () => void;
  onSelect: (order: StaffOrder) => void;
  onQuickAction?: (order: StaffOrder, kind: OrderQuickActionKind) => void;
}) {
  const { t: copy, label, locale } = useLocale();
  const showBulkSelect = !admin && Boolean(onToggleSelect);
  const paidOrders = showBulkSelect ? orders.filter((o) => o.status === "PAID") : [];
  const allPaidSelected = paidOrders.length > 0 && paidOrders.every((o) => selectedIds?.has(o.id));
  return (
    <div className="erp-table-wrap" tabIndex={0} role="region" aria-label={copy("tableScrollHint")}><p className="erp-table-hint">{copy("tableScrollHint")}</p>
      <table className="erp-table">
        <thead>
          <tr>
            {showBulkSelect && (
              <th className="erp-col-check">
                <input
                  type="checkbox"
                  aria-label={copy("erpSelectAllPaid")}
                  disabled={paidOrders.length === 0}
                  checked={allPaidSelected}
                  onChange={() => onToggleSelectAll?.()}
                />
              </th>
            )}
            {[
              copy("erp70"),
              copy("erp71"),
              copy("erp72"),
              copy("erp73"),
              copy("erp74"),
              copy("erp75"),
            ].map((heading) => (
              <th key={heading}>{heading}</th>
            ))}
          </tr>
        </thead>
        <tbody>
          {orders.map((order) => {
            const primary = onQuickAction
              ? resolvePrimaryAction(order, admin)
              : null;
            const busy = busyOrderId === order.id;
            const selectable = showBulkSelect && order.status === "PAID";
            const isOverdueEta = Boolean(
              order.hasOrderItem &&
                order.expectedEtaDate &&
                Date.parse(order.expectedEtaDate) < Date.now() &&
                ["PAID", "CONFIRMED", "WAITING_RESTOCK", "PACKING"].includes(order.status),
            );
            const hasCustomerNote = Boolean(order.customerNote?.trim());
            const handleRowClick = (event: MouseEvent<HTMLTableRowElement>) => {
              if (isInteractiveTarget(event.target)) return;
              if (window.getSelection()?.toString()) return;
              onSelect(order);
            };
            return (
              <tr
                key={order.id}
                data-clickable="true"
                data-highlighted={highlightedOrderId === order.id ? "true" : undefined}
                onClick={handleRowClick}
              >
                {showBulkSelect && (
                  <td className="erp-col-check">
                    <input
                      type="checkbox"
                      aria-label={order.orderCode}
                      disabled={!selectable}
                      checked={selectable && Boolean(selectedIds?.has(order.id))}
                      onChange={() => onToggleSelect?.(order.id)}
                    />
                  </td>
                )}
                <td>
                  <span className="erp-row-code">
                    <span className="tabular-nums">{order.orderCode}</span>
                    <ChevronRight size={14} className="erp-row-affordance" aria-hidden="true" />
                  </span>
                  <small className="ww-muted tabular-nums" style={{ display: "block" }}>
                    {formatDate(order.createdAt, locale, true)}
                  </small>
                  {hasCustomerNote && (
                    <span className="erp-meta-pill" title={order.customerNote ?? undefined}>
                      <StickyNote size={11} aria-hidden="true" /> {copy("erpOrderHasNote")}
                    </span>
                  )}
                </td>
                <td>
                  {order.customerName}
                  <br />
                  {order.customerPhone}
                </td>
                <td>
                  {order.shippingMethod === "SPX_STANDARD"
                    ? "SPX"
                    : copy("erp76")}
                  {order.isFreeShipApplied && (
                    <p className="erp-money">{copy("erp77")}</p>
                  )}
                  <p>{order.expectedEtaText}</p>
                  <p>{order.trackingCode}</p>
                </td>
                <td className="erp-money">
                  {order.finalAmount.toLocaleString(locale)}đ
                </td>
                <td>
                  <div className="erp-status-stack">
                    <StatusBadge tone={orderStatusTone(order.status)}>
                      {label(order.status)}
                    </StatusBadge>
                    <StatusBadge tone={paymentStatusTone(order.paymentStatus)}>
                      {label(order.paymentStatus)}
                    </StatusBadge>
                    {isOverdueEta && (
                      <StatusBadge tone="error">{copy("erpOrderOverdueBadge")}</StatusBadge>
                    )}
                  </div>
                </td>
                <td>
                  <div className="erp-actions">
                    {primary && onQuickAction && (
                      <Button
                        state={busy ? "loading" : "default"}
                        disabled={busyOrderId !== null}
                        onClick={() => onQuickAction(order, primary.kind)}
                      >
                        {copy(primary.labelKey)}
                      </Button>
                    )}
                    <Button variant="secondary" onClick={() => onSelect(order)}>
                      {copy("erp79")}
                    </Button>
                  </div>
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
      {!orders.length && <p className="erp-panel">{copy("erp80")}</p>}
    </div>
  );
}
