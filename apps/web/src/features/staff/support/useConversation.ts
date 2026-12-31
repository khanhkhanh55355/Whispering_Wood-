"use client";
import { useLocale } from "@/features/account/AppProviders";
import { useEffect, useRef, useState } from "react";
import { useResource, useAuthForm, useVisiblePolling } from "../useErp";
import { staffApi } from "@/lib/api/staff.api";
import type { StaffConversation } from "@/types/support.types";
import { CANNED_REPLIES } from "./cannedReplies";
import { ticketMessages } from "./conversationMessages";
export function useConversation({
  conversation: c,
  saved,
}: {
  conversation: StaffConversation;
  saved: () => void;
}) {
  const { t: copy, label, locale } = useLocale();
  const [status, setStatus] = useState(c.status);
  const [statusDraft, setStatusDraft] = useState(c.status);
  const [attachments, setAttachments] = useState<string[]>([]);
  const [body, setBody] = useState("");
  const [edit, setEdit] = useState(false);
  const [showProductPicker, setShowProductPicker] = useState(false);
  const [productQuery, setProductQuery] = useState("");
  const form = useAuthForm();
  const messages = useResource(() => ticketMessages(c.id), `messages:${c.id}`);
  const context360 = useResource(
    () => staffApi.conversationContext(c.id).then((r) => r.data),
    `conv-context:${c.id}`,
  );
  const productSearch = useResource(
    () =>
      staffApi
        .products({ q: productQuery.trim() || undefined, limit: 5, isPublished: true })
        .then((r) => r.data),
    `cskh-products:${productQuery.trim()}`,
    showProductPicker,
  );
  const cannedList = CANNED_REPLIES[locale] ?? CANNED_REPLIES.vi;
  const slashMatch = body.startsWith("/") ? body.trim().toLowerCase() : "";
  const matchingCanned = slashMatch
    ? cannedList.filter(
        (item) =>
          item.code.includes(slashMatch) || item.label.toLowerCase().includes(slashMatch.slice(1)),
      )
    : [];
  const retry = messages.retry;
  useVisiblePolling(retry, 5000);
  const messageList = useRef<HTMLDivElement>(null);
  const stickToBottom = useRef(true);
  const initializedConversation = useRef<string | null>(null);
  const lastMessageId = messages.data?.at(-1)?.id;
  useEffect(() => {
    setStatus(c.status);
    setStatusDraft(c.status);
  }, [c.status]);
  useEffect(() => {
    const element = messageList.current;
    if (!element || !lastMessageId) return;
    const isInitialLoad = initializedConversation.current !== c.id;
    if (isInitialLoad || stickToBottom.current) {
      element.scrollTop = element.scrollHeight;
      stickToBottom.current = true;
      initializedConversation.current = c.id;
    }
  }, [c.id, lastMessageId]);
  useEffect(() => {
    const element = messageList.current;
    if (!element || typeof ResizeObserver === "undefined") return;
    const observer = new ResizeObserver(() => {
      if (stickToBottom.current) element.scrollTop = element.scrollHeight;
    });
    observer.observe(element);
    return () => observer.disconnect();
  }, [c.id]);
  const handleScroll = () => {
    const element = messageList.current;
    if (!element) return;
    stickToBottom.current = element.scrollHeight - element.scrollTop - element.clientHeight < 48;
  };
  const used = messages.data?.reduce((n, m) => n + (m.attachments?.length ?? 0), 0) ?? 0;
  const remaining =
    Math.max(0, Math.min(5 - attachments.length, (c.type === "ORDER_TICKET" ? 10 : 15) - used - attachments.length));
  return {
    c,
    saved,
    copy,
    label,
    locale,
    status,
    setStatus,
    statusDraft,
    setStatusDraft,
    attachments,
    setAttachments,
    body,
    setBody,
    edit,
    setEdit,
    showProductPicker,
    setShowProductPicker,
    productQuery,
    setProductQuery,
    form,
    messages,
    context360,
    productSearch,
    cannedList,
    slashMatch,
    matchingCanned,
    retry,
    messageList,
    stickToBottom,
    initializedConversation,
    lastMessageId,
    handleScroll,
    used,
    remaining,
  };
}
export type ConversationContext = ReturnType<typeof useConversation>;
