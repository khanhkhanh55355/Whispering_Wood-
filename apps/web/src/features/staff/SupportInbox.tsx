"use client";
import { useLocale } from "@/features/account/AppProviders";
import { useEffect, useMemo, useState } from "react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useAccount } from "@/features/account/AppProviders";
import { useResource, useVisiblePolling } from "./useErp";
import { staffApi } from "@/lib/api/staff.api";
import {
  ErpHeading,
  ErpState,
  Pager,
  StatusBadge,
  ticketStatusTone,
} from "@/components/admin/ErpUi";
import { Button } from "@/components/ui/Button";
import { BoneSkeleton } from "@/components/ui/BoneSkeleton";
import { ErpInboxFixture } from "@/components/ui/SkeletonFixtures";
import type { StaffConversation, SupportType, TicketStatus } from "@/types/support.types";
import { supportTypes } from "./support/cannedReplies";
import { ticketStatuses } from "./support/cannedReplies";
import { Conversation } from "./support/ConversationPane";
import { summarizeSupportPreview } from "@/features/support/messageLinks";

export function SupportInbox() {
  const { t: copy, label } = useLocale();
  const { user } = useAccount();
  const params = useSearchParams();
  const router = useRouter();
  const path = usePathname();
  const [page, setPage] = useState(1);
  const typeParam = params.get("type");
  const statusParam = params.get("status");
  const type =
    typeParam && supportTypes.includes(typeParam as SupportType)
      ? (typeParam as SupportType)
      : undefined;
  const status =
    statusParam && ticketStatuses.includes(statusParam as TicketStatus)
      ? (statusParam as TicketStatus)
      : undefined;
  const updateQuery = (key: "type" | "status", value: string) => {
    const next = new URLSearchParams(params.toString());
    if (value) next.set(key, value);
    else next.delete(key);
    const qs = next.toString();
    router.replace(qs ? `${path}?${qs}` : path, { scroll: false });
    setPage(1);
  };
  const initialConvId = params.get("id");
  const [selectedId, setSelectedId] = useState<string | null>(initialConvId);
  const [selectedCache, setSelectedCache] = useState<StaffConversation | null>(null);
  useEffect(() => {
    if (initialConvId) setSelectedId(initialConvId);
  }, [initialConvId]);
  const [quickFilter, setQuickFilter] = useState("");
  const list = useResource(
    () => staffApi.conversations({ page, type, status }),
    `inbox:${user?.id}:${page}:${type}:${status}`,
    user?.role === "STAFF",
  );
  const retry = list.retry;
  useVisiblePolling(retry, 5000, user?.role === "STAFF");

  const conversations = useMemo(() => list.data?.data ?? [], [list.data]);
  const liveSelected = useMemo(
    () => (selectedId ? (conversations.find((item) => item.id === selectedId) ?? null) : null),
    [conversations, selectedId],
  );
  useEffect(() => {
    if (liveSelected) setSelectedCache(liveSelected);
  }, [liveSelected]);
  const selected =
    liveSelected ?? (selectedId && selectedCache?.id === selectedId ? selectedCache : null);

  const filteredConversations = useMemo(() => {
    const term = quickFilter.trim().toLowerCase();
    if (!term) return conversations;
    return conversations.filter((c) =>
      [
        c.ticketCode,
        c.displayName,
        c.order?.orderCode,
        c.subject,
        c.contextProduct?.titleVi,
        c.contextProduct?.titleEn,
      ]
        .filter(Boolean)
        .join(" ")
        .toLowerCase()
        .includes(term),
    );
  }, [conversations, quickFilter]);

  if (user?.role === "ADMIN")
    return (
      <>
        <ErpHeading title={copy("erp10")} />
        <p className="erp-panel">{copy("erp368")}</p>
      </>
    );
  return (
    <>
      <ErpHeading title={copy("erp369")} />
      <div className="erp-actions erp-filter-bar">
        <label>
          {copy("erp370")}
          <select
            className="ww-input"
            value={type ?? ""}
            onChange={(e) => updateQuery("type", e.target.value)}
          >
            <option value="">{copy("erp332")}</option>
            <option value="LIVE_CHAT">{copy("erp371")}</option>
            <option value="ORDER_TICKET">{copy("erp372")}</option>
          </select>
        </label>
        <label>
          {copy("erp74")}
          <select
            className="ww-input"
            value={status ?? ""}
            onChange={(e) => updateQuery("status", e.target.value)}
          >
            <option value="">{copy("erp332")}</option>
            {ticketStatuses.map((s) => (
              <option key={s} value={s}>
                {label(s)}
              </option>
            ))}
          </select>
        </label>
        <label>
          {copy("erpSupportQuickFilter")}
          <input
            type="search"
            className="ww-input"
            placeholder={copy("erpSupportQuickFilterPlaceholder")}
            maxLength={255}
            value={quickFilter}
            onChange={(e) => setQuickFilter(e.target.value)}
          />
        </label>
        <Button variant="secondary" onClick={list.retry}>
          {copy("erp334")}
        </Button>
      </div>
      <ErpState error={list.error} retry={list.retry} />
      <BoneSkeleton
        name="erp-support-inbox"
        surface="erp"
        loading={list.loading}
        fixture={<ErpInboxFixture />}
      >
        <div className="erp-support-workspace">
          <section className="erp-form erp-inbox-list">
            {filteredConversations.map((c) => (
              <button
                className={`erp-panel erp-inbox-item text-left ${selected?.id === c.id ? "erp-selected" : ""}`}
                key={c.id}
                onClick={() => {
                  setSelectedId(c.id);
                  setSelectedCache(c);
                }}
                aria-pressed={selected?.id === c.id}
              >
                <span className="erp-inbox-head">
                  <strong>{c.ticketCode ?? copy("erp371")}</strong>
                  <StatusBadge tone={ticketStatusTone(c.status)}>{label(c.status)}</StatusBadge>
                </span>
                <p className="erp-inbox-meta">
                  {c.displayName}
                  {(c.subject ?? c.contextProduct?.titleVi) ? ` · ${c.subject ?? c.contextProduct?.titleVi}` : ""}
                </p>
                {c.lastMessage?.body && (
                  <p className="erp-inbox-preview">{summarizeSupportPreview(c.lastMessage.body)}</p>
                )}
                {c.type === "ORDER_TICKET" && (
                  <p className="erp-inbox-meta">
                    {c.order?.orderCode} ·{" "}
                    {c.isTicketWindowOpen ? copy("openTicketWindow") : copy("erp373")}
                  </p>
                )}
              </button>
            ))}
            {list.data && !filteredConversations.length && (
              <p className="erp-panel">{copy("erp374")}</p>
            )}
            {list.data && <Pager page={page} onPage={setPage} total={list.data.meta?.total ?? 0} />}
          </section>
          {selected ? (
            <Conversation
              key={selected.id}
              conversation={selected}
              saved={list.retry}
              onClose={() => {
                setSelectedId(null);
                setSelectedCache(null);
              }}
            />
          ) : (
            <p className="erp-panel erp-conv-empty">{copy("erp375")}</p>
          )}
        </div>
      </BoneSkeleton>
    </>
  );
}
