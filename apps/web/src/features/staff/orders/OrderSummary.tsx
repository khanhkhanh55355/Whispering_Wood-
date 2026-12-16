"use client";
import { Check, Copy } from "lucide-react";
import { StatusBadge, orderStatusTone, paymentStatusTone } from "@/components/admin/ErpUi";
import { Button } from "@/components/ui/Button";
import type { OrderActionsContext } from "./useOrderActions";
export function OrderSummary({
  order,
  copy,
  label,
  locale,
  copiedField,
  copyText,
  fullAddress,
}: Pick<
  OrderActionsContext,
  "order" | "copy" | "label" | "locale" | "tracking" | "copiedField" | "copyText" | "fullAddress"
>) {
  return (
    <div className="erp-order-meta">
      <div className="erp-actions">
        <StatusBadge tone={orderStatusTone(order.status)}>{label(order.status)}</StatusBadge>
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
          {copiedField === "code" ? (
            <Check size={14} aria-hidden="true" />
          ) : (
            <Copy size={14} aria-hidden="true" />
          )}
          <span>{copiedField === "code" ? copy("erpCopied") : copy("erpCopyOrderCode")}</span>
        </Button>
        <Button
          type="button"
          variant="secondary"
          data-copied={copiedField === "phone" ? "true" : undefined}
          onClick={() => copyText("phone", order.customerPhone)}
        >
          {copiedField === "phone" ? (
            <Check size={14} aria-hidden="true" />
          ) : (
            <Copy size={14} aria-hidden="true" />
          )}
          <span>{copiedField === "phone" ? copy("erpCopied") : copy("erpCopyPhone")}</span>
        </Button>
        <Button
          type="button"
          variant="secondary"
          data-copied={copiedField === "address" ? "true" : undefined}
          onClick={() => copyText("address", fullAddress)}
        >
          {copiedField === "address" ? (
            <Check size={14} aria-hidden="true" />
          ) : (
            <Copy size={14} aria-hidden="true" />
          )}
          <span>{copiedField === "address" ? copy("erpCopied") : copy("erpCopyAddress")}</span>
        </Button>
        {order.trackingCode && (
          <Button
            type="button"
            variant="secondary"
            data-copied={copiedField === "tracking" ? "true" : undefined}
            onClick={() => copyText("tracking", order.trackingCode!)}
          >
            {copiedField === "tracking" ? (
              <Check size={14} aria-hidden="true" />
            ) : (
              <Copy size={14} aria-hidden="true" />
            )}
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
  );
}
