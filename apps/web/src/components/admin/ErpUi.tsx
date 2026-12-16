"use client";
import { useLocale } from "@/features/account/AppProviders";
import type { ReactNode } from "react";
import { Button } from "@/components/ui/Button";
import { AppError } from "@/lib/api/client";
import type { OrderStatus, PaymentStatus } from "@/types/orders.types";
import type { StockMode } from "@/types/catalog.types";
import type { TicketStatus } from "@/types/support.types";

export type StatusTone = "celestial" | "gold" | "rose" | "error" | "neutral";

export function StatusBadge({
  tone = "neutral",
  children,
}: {
  tone?: StatusTone;
  children: ReactNode;
}) {
  return (
    <span className="erp-status-badge" data-tone={tone}>
      <span className="erp-status-dot" aria-hidden="true" />
      <span>{children}</span>
    </span>
  );
}

export function ErpTabs<T extends string>({
  tabs,
  active,
  onSelect,
  label,
}: {
  tabs: { key: T; label: string; disabled?: boolean; dotTone?: StatusTone }[];
  active: T;
  onSelect: (key: T) => void;
  label: string;
}) {
  return (
    <div className="erp-tabs" role="tablist" aria-label={label}>
      {tabs.map((tab) => (
        <button
          key={tab.key}
          type="button"
          role="tab"
          aria-selected={active === tab.key}
          disabled={tab.disabled}
          className={`erp-tab${active === tab.key ? " erp-selected" : ""}`}
          onClick={() => onSelect(tab.key)}
        >
          {tab.dotTone && (
            <span
              className="erp-status-dot erp-tab-dot"
              data-tone={tab.dotTone}
              aria-hidden="true"
            />
          )}
          <span>{tab.label}</span>
        </button>
      ))}
    </div>
  );
}

export function orderStatusTone(status: OrderStatus): StatusTone {
  switch (status) {
    case "PAID":
    case "CONFIRMED":
    case "SHIPPING":
    case "COMPLETED":
      return "celestial";
    case "PENDING_PAYMENT":
    case "WAITING_RESTOCK":
    case "PACKING":
      return "gold";
    case "REFUNDED":
      return "rose";
    case "PENDING_RECONCILE":
    case "CANCELLED_EXPIRED":
    case "CANCELLED_BY_USER":
    case "CANCELLED_BY_ADMIN":
      return "error";
    default:
      return "neutral";
  }
}

export function paymentStatusTone(status: PaymentStatus): StatusTone {
  switch (status) {
    case "PAID":
      return "celestial";
    case "UNPAID":
      return "gold";
    case "PARTIALLY_REFUNDED":
    case "REFUNDED":
      return "rose";
    case "RECONCILING":
      return "error";
    default:
      return "neutral";
  }
}

export function stockModeTone(mode: StockMode): StatusTone {
  switch (mode) {
    case "IN_STOCK":
      return "celestial";
    case "ORDER":
      return "gold";
    case "PRE_ORDER":
      return "rose";
    case "OUT_OF_STOCK":
      return "error";
    default:
      return "neutral";
  }
}

export function ticketStatusTone(status: TicketStatus): StatusTone {
  switch (status) {
    case "OPEN":
    case "RESOLVED":
      return "celestial";
    case "IN_PROGRESS":
      return "gold";
    case "CLOSED":
      return "neutral";
    default:
      return "neutral";
  }
}
export function ErpHeading({
  title,
  children,
}: {
  title: string;
  children?: ReactNode;
}) {
  return (
    <div className="erp-heading">
      <h1>{title}</h1>
      <div className="erp-actions">{children}</div>
    </div>
  );
}
export function ErpState({
  loading,
  error,
  retry,
}: {
  loading?: boolean;
  error?: Error | null;
  retry?: () => void;
}) {
  const { t: copy, errorText } = useLocale();
  if (loading)
    return (
      <div role="status" className="erp-panel erp-skeleton">
        <span className="ww-shimmer-line ww-shimmer-line--short" aria-hidden="true" />
        <span className="ww-shimmer-line" aria-hidden="true" />
        <span className="ww-shimmer-line ww-shimmer-line--mid" aria-hidden="true" />
        <span className="erp-skeleton-text">{copy("erp37")}</span>
      </div>
    );
  if (!error) return null;
  return (
    <div role="alert" className="erp-panel ww-error">
      <p>{errorText(error)}</p>
      {error instanceof AppError && error.status === 403 && (
        <p>{copy("erp38")}</p>
      )}
      {retry && (
        <Button variant="secondary" onClick={retry}>
          {copy("erp39")}</Button>
      )}
    </div>
  );
}
export function Pager({
  page,
  total,
  limit = 24,
  onPage,
}: {
  page: number;
  total: number;
  limit?: number;
  onPage: (page: number) => void;
}) {
  const { t: copy } = useLocale();
  return (
    <div className="erp-actions">
      <Button
        variant="secondary"
        disabled={page <= 1}
        onClick={() => onPage(page - 1)}
      >
        {copy("erp40")}</Button>
      <span>
        {copy("erp41")}{" "}{page} · {total} {copy("erp42")}</span>
      <Button
        variant="secondary"
        disabled={page * limit >= total}
        onClick={() => onPage(page + 1)}
      >
        {copy("erp43")}</Button>
    </div>
  );
}
export function saveFile(blob: Blob, name: string) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
