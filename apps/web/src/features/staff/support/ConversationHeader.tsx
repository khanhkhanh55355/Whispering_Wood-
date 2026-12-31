"use client";
import Link from "next/link";
import { X } from "lucide-react";
import { staffApi } from "@/lib/api/staff.api";
import { StatusBadge, orderStatusTone, ticketStatusTone } from "@/components/admin/ErpUi";
import { Button } from "@/components/ui/Button";
import type { TicketStatus } from "@/types/support.types";
import { ticketStatuses } from "./cannedReplies";
import type { ConversationContext } from "./useConversation";
export function ConversationHeader({
  c,
  saved,
  copy,
  label,
  locale,
  status,
  setStatus,
  statusDraft,
  setStatusDraft,
  edit,
  setEdit,
  form,
  onClose,
}: Pick<
  ConversationContext,
  | "c"
  | "saved"
  | "copy"
  | "label"
  | "locale"
  | "status"
  | "setStatus"
  | "statusDraft"
  | "setStatusDraft"
  | "edit"
  | "setEdit"
  | "form"
> & { onClose?: () => void }) {
  return (
    <div className="erp-conv-header">
      <div className="erp-conv-top-row">
        <div className="erp-conv-identity">
          <h2>
            {c.ticketCode ?? copy("erp371")} · {c.displayName}
          </h2>
          <StatusBadge tone={ticketStatusTone(status)}>{label(status)}</StatusBadge>
        </div>

        <div className="erp-actions erp-conv-controls">
          <form
            className="erp-actions erp-conv-status-form"
            onSubmit={(e) => {
              e.preventDefault();
              void form.run(async () => {
                await staffApi.updateConversation(c.id, { status: statusDraft });
                setStatus(statusDraft);
                saved();
              });
            }}
          >
            <label className="erp-conv-status-label">
              <span className="ww-muted">{copy("erp74")}</span>
              <select
                className="ww-input"
                name="status"
                value={statusDraft}
                onChange={(e) => setStatusDraft(e.target.value as TicketStatus)}
              >
                {ticketStatuses.map((s) => (
                  <option key={s} value={s}>
                    {label(s)}
                  </option>
                ))}
              </select>
            </label>
            <Button type="submit" disabled={form.busy}>
              {copy("erp387")}
            </Button>
          </form>
          {c.customer && (
            <Button
              type="button"
              variant="secondary"
              aria-expanded={edit}
              onClick={() => setEdit(!edit)}
            >
              {copy("erp388")}
            </Button>
          )}
          {onClose && (
            <button
              type="button"
              className="erp-conv-close-btn"
              aria-label={copy("close")}
              title={copy("close")}
              onClick={onClose}
            >
              <X size={16} aria-hidden="true" />
            </button>
          )}
        </div>
      </div>

      {(c.order || c.contextProduct) && (
        <div className="erp-actions erp-conv-context">
          {c.order && (
            <>
              <Link
                className="ww-text-link"
                href={`/admin/don-hang?q=${encodeURIComponent(c.order.orderCode)}`}
              >
                {copy("erp70")}: {c.order.orderCode} ↗
              </Link>
              {c.order.status && (
                <StatusBadge tone={orderStatusTone(c.order.status)}>
                  {label(c.order.status)}
                </StatusBadge>
              )}
              {c.type === "ORDER_TICKET" && (
                <StatusBadge tone={c.isTicketWindowOpen ? "celestial" : "rose"}>
                  {c.isTicketWindowOpen ? copy("openTicketWindow") : copy("erp373")}
                </StatusBadge>
              )}
            </>
          )}
          {c.contextProduct && (
            <Link
              className="ww-text-link"
              href={`/san-pham/${c.contextProduct.slug}`}
              target="_blank"
              rel="noreferrer"
            >
              {copy("erp159")}:{" "}
              {locale === "vi"
                ? c.contextProduct.titleVi
                : c.contextProduct.titleEn || c.contextProduct.titleVi}{" "}
              ↗
            </Link>
          )}
        </div>
      )}
    </div>
  );
}
