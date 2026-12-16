"use client";
import { useLocale } from "@/features/account/AppProviders";
import { useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useAccount } from "@/features/account/AppProviders";
import { useResource, useAuthForm, useVisiblePolling } from "./useErp";
import { staffApi } from "@/lib/api/staff.api";
import { supportApi } from "@/lib/api/support.api";
import { uploadSignedMedia, AppError } from "@/lib/api/client";
import {
  ErpHeading,
  ErpState,
  Pager,
  StatusBadge,
  orderStatusTone,
  ticketStatusTone,
} from "@/components/admin/ErpUi";
import { AuditLogTable } from "@/components/admin/AuditLogTable";
import { Button } from "@/components/ui/Button";
import { Input } from "@/components/ui/Input";
import { BoneSkeleton } from "@/components/ui/BoneSkeleton";
import { ErpInboxFixture } from "@/components/ui/SkeletonFixtures";
import { emitToast } from "@/lib/toast";
import { MIN_BIRTHDAY, PHONE_PATTERN, failValidation, isValidPhone, optionalTrimmed, requireTrimmed, todayVn } from "@/lib/validation";
import type {
  StaffConversation,
  SupportMessage,
  SupportType,
  TicketStatus,
  MediaSignRequest,
} from "@/types/support.types";
const supportTypes: SupportType[] = ["LIVE_CHAT", "ORDER_TICKET"];
const ticketStatuses: TicketStatus[] = ["OPEN", "IN_PROGRESS", "RESOLVED", "CLOSED"];

const CANNED_REPLIES: Record<"vi" | "en" | "zh" | "ko", { code: string; label: string; text: string }[]> = {
  vi: [
    { code: "/freeship", label: "Auto Freeship ≥ 2 bộ", text: "Đơn hàng từ 2 bộ trở lên giao SPX Tiêu chuẩn được tự động miễn phí vận chuyển (Auto Freeship) bạn nhé." },
    { code: "/sepay", label: "Hướng dẫn SEPay VietQR", text: "Shop nhận thanh toán chuyển khoản tự động qua mã SEPay VietQR (không nhận COD). Bạn giữ nguyên nội dung chuyển khoản mã đơn để hệ thống tự động xác nhận ngay." },
    { code: "/order", label: "Thời gian hàng Order", text: "Hàng Order/Đặt trước có thời gian dự kiến ghi rõ trên từng phiên bản (thường 10–14 ngày). Nếu đơn có cả hàng có sẵn và hàng Order, shop giao chung 1 đợt khi đủ hàng." },
    { code: "/48h", label: "Chính sách hỗ trợ 48h", text: "Bạn vui lòng quay video mở hộp liền mạch khi nhận hàng và gửi Ticket hỗ trợ trong vòng 48 giờ kể từ khi đơn hoàn thành để shop xử lý đổi/hỗ trợ nhanh nhất." },
    { code: "/tracking", label: "Tra cứu mã vận đơn SPX", text: "Khi đơn chuyển sang trạng thái Đang giao, shop sẽ cập nhật mã vận đơn SPX và gửi email tự động; bạn có thể tra cứu trực tiếp tại mục Tra cứu đơn trên website." },
  ],
  en: [
    { code: "/freeship", label: "Auto Freeship 2+ decks", text: "Orders with 2 or more decks via SPX Standard automatically receive free shipping." },
    { code: "/sepay", label: "SEPay VietQR guide", text: "We accept automated SEPay VietQR bank transfers (no COD). Please keep the exact order code in the transfer memo for instant confirmation." },
    { code: "/order", label: "Order ETA policy", text: "Order/Pre-order editions ship according to the listed ETA. Mixed carts ship together once all items arrive." },
    { code: "/48h", label: "48h unboxing support", text: "Please record a continuous unboxing video and open a Support Ticket within 48 hours of order completion so we can assist right away." },
    { code: "/tracking", label: "SPX tracking lookup", text: "Once dispatched, we attach the SPX tracking code and email it to you; you can also check anytime via Order Lookup." },
  ],
  zh: [
    { code: "/freeship", label: "满2副自动免运费", text: "SPX 标准配送满 2 副及以上自动免运费。" },
    { code: "/sepay", label: "SEPay VietQR 说明", text: "本店仅支持 SEPay VietQR 自动转账确认（不支持货到付款），请保留完整订单号作为转账备注。" },
    { code: "/order", label: "预订到货周期", text: "预订/代购版本将按页面标注的预计到货时间发货；现货与预订混单将在齐货后一并寄出。" },
    { code: "/48h", label: "48小时售后说明", text: "签收时请录制完整开箱视频，并在订单完成后的 48 小时内提交工单以便快速处理。" },
    { code: "/tracking", label: "SPX 物流查询", text: "发货后系统将更新 SPX 运单号并发送邮件，您也可以在网站的订单查询页随时查看。" },
  ],
  ko: [
    { code: "/freeship", label: "2개 이상 자동 무료배송", text: "SPX 표준 배송 기준 2개 이상 주문 시 자동으로 무료배송이 적용됩니다." },
    { code: "/sepay", label: "SEPay VietQR 안내", text: "SEPay VietQR 자동 이체만 지원합니다(착불 불가). 이체 메모에 주문번호를 그대로 입력해 주세요." },
    { code: "/order", label: "예약/주문 상품 ETA", text: "주문/예약 상품은 안내된 예상 입고일에 맞춰 발송되며, 혼합 주문은 모든 상품 입고 후 일괄 배송됩니다." },
    { code: "/48h", label: "48시간 개봉 지원", text: "수령 시 끊김 없는 개봉 영상을 촬영해 주시고 주문 완료 후 48시간 이내에 티켓을 접수해 주세요." },
    { code: "/tracking", label: "SPX 운송장 조회", text: "출고 시 SPX 운송장 번호가 이메일로 발송되며 웹사이트 주문 조회에서도 확인 가능합니다." },
  ],
};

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
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [selectedCache, setSelectedCache] = useState<StaffConversation | null>(
    null,
  );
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
    () =>
      selectedId
        ? (conversations.find((item) => item.id === selectedId) ?? null)
        : null,
    [conversations, selectedId],
  );
  useEffect(() => {
    if (liveSelected) setSelectedCache(liveSelected);
  }, [liveSelected]);
  const selected =
    liveSelected ??
    (selectedId && selectedCache?.id === selectedId ? selectedCache : null);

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
        <p className="erp-panel">
          {copy("erp368")}</p>
        <AuditLogTable />
      </>
    );
  return (
    <>
      <ErpHeading title={copy("erp369")} />
      <div className="erp-actions erp-filter-bar">
        <label>
          {copy("erp370")}<select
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
          {copy("erp74")}<select
            className="ww-input"
            value={status ?? ""}
            onChange={(e) => updateQuery("status", e.target.value)}
          >
            <option value="">{copy("erp332")}</option>
            {ticketStatuses.map((s) => (
              <option key={s} value={s}>{label(s)}</option>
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
          {copy("erp334")}</Button>
      </div>
      <ErpState error={list.error} retry={list.retry} />
      <BoneSkeleton
        name="erp-support-inbox"
        surface="erp"
        loading={list.loading}
        fixture={<ErpInboxFixture />}
      >
        <div className="erp-grid">
          <section className="erp-form erp-inbox-list">
            {filteredConversations.map((c) => (
              <button
                className={`erp-panel text-left ${selected?.id === c.id ? "erp-selected" : ""}`}
                key={c.id}
                onClick={() => {
                  setSelectedId(c.id);
                  setSelectedCache(c);
                }}
                aria-pressed={selected?.id === c.id}
              >
                <span className="erp-inbox-head">
                  <strong>{c.ticketCode ?? copy("erp371")}</strong>
                  <StatusBadge tone={ticketStatusTone(c.status)}>
                    {label(c.status)}
                  </StatusBadge>
                </span>
                <p>
                  {c.displayName} · {c.subject ?? c.contextProduct?.titleVi}
                </p>
                <p>{c.lastMessage?.body}</p>
                {c.type === "ORDER_TICKET" && (
                  <p>
                    {c.order?.orderCode} ·{" "}
                    {c.isTicketWindowOpen
                      ? copy("openTicketWindow")
                      : copy("erp373")}
                  </p>
                )}
              </button>
            ))}
            {list.data && !filteredConversations.length && (
              <p className="erp-panel">{copy("erp374")}</p>
            )}
            {list.data && (
              <Pager
                page={page}
                onPage={setPage}
                total={list.data.meta?.total ?? 0}
              />
            )}
          </section>
          {selected ? (
            <Conversation
              key={selected.id}
              conversation={selected}
              saved={list.retry}
            />
          ) : (
            <p className="erp-panel">
              {copy("erp375")}</p>
          )}
        </div>
      </BoneSkeleton>
    </>
  );
}
async function ticketMessages(id: string) {
  let before: string | undefined;
  const all: SupportMessage[] = [];
  for (;;) {
    const chunk = (await staffApi.messages(id, { limit: 100, before })).data;
    all.unshift(...chunk);
    if (chunk.length < 100) break;
    before = chunk[0].id;
  }
  return all;
}
function Conversation({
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
    () => staffApi.products({ q: productQuery.trim() || undefined, limit: 5, isPublished: true }).then((r) => r.data),
    `cskh-products:${productQuery.trim()}`,
    showProductPicker,
  );
  const cannedList = CANNED_REPLIES[locale] ?? CANNED_REPLIES.vi;
  const slashMatch = body.startsWith("/") ? body.trim().toLowerCase() : "";
  const matchingCanned = slashMatch
    ? cannedList.filter((item) => item.code.includes(slashMatch) || item.label.toLowerCase().includes(slashMatch.slice(1)))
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

  const handleScroll = () => {
    const element = messageList.current;
    if (!element) return;
    stickToBottom.current =
      element.scrollHeight - element.scrollTop - element.clientHeight < 48;
  };

  const used =
    messages.data?.reduce((n, m) => n + (m.attachments?.length ?? 0), 0) ?? 0;
  const remaining =
    c.type === "ORDER_TICKET"
      ? Math.max(0, 5 - used - attachments.length)
      : 5 - attachments.length;
  return (
    <section className="erp-panel erp-form">
      <div className="erp-conv-header">
        <div className="erp-inbox-head">
          <h2>
            {c.ticketCode ?? copy("erp371")} · {c.displayName}
          </h2>
          <StatusBadge tone={ticketStatusTone(status)}>
            {label(status)}
          </StatusBadge>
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
                    {c.isTicketWindowOpen
                      ? copy("openTicketWindow")
                      : copy("erp373")}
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
                  : (c.contextProduct.titleEn || c.contextProduct.titleVi)}{" "}
                ↗
              </Link>
            )}
          </div>
        )}

        <div className="erp-actions erp-conv-controls">
          <form
            className="erp-actions"
            onSubmit={(e) => {
              e.preventDefault();
              void form.run(async () => {
                await staffApi.updateConversation(c.id, { status: statusDraft });
                setStatus(statusDraft);
                saved();
              });
            }}
          >
            <label>
              {copy("erp74")}
              <select
                className="ww-input"
                name="status"
                value={statusDraft}
                onChange={(e) => setStatusDraft(e.target.value as TicketStatus)}
              >
                {ticketStatuses.map((s) => (
                  <option key={s} value={s}>{label(s)}</option>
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
        </div>
      </div>

      {edit && c.customer && <CustomerAssist id={c.customer.id} />}

      {context360.data && (
        <aside className="erp-customer-360" aria-label={copy("erpCustomer360")}>
          <div className="erp-360-head">
            <strong>{copy("erpCustomer360")}</strong>
            <div className="erp-actions">
              {context360.data.customer ? (
                <>
                  <StatusBadge tone={context360.data.customer.tier === "VIP" ? "gold" : "celestial"}>
                    {label(context360.data.customer.tier)}
                  </StatusBadge>
                  <span className="ww-muted tabular-nums">
                    {context360.data.customer.availablePoints} {copy("points")}
                  </span>
                </>
              ) : (
                <span className="ww-muted">{context360.data.guestContact ?? copy("erpCustomerSender")}</span>
              )}
            </div>
          </div>
          <div className="erp-360-stats tabular-nums">
            <span>
              {copy("erpCustomerOrdersCount")}: <strong>{context360.data.totalOrders}</strong>
            </span>
            <span>
              {copy("erpCustomerLtv")}: <strong className="erp-money">{context360.data.totalSpent.toLocaleString(locale)}đ</strong>
            </span>
          </div>
          {context360.data.recentOrders.length > 0 && (
            <div className="erp-360-orders">
              <small className="ww-muted">{copy("erpCustomerRecentOrders")}</small>
              <ul>
                {context360.data.recentOrders.map((o) => (
                  <li key={o.id}>
                    <Link className="ww-text-link tabular-nums" href={`/admin/don-hang?q=${encodeURIComponent(o.orderCode)}`}>
                      {o.orderCode} ↗
                    </Link>
                    <StatusBadge tone={orderStatusTone(o.status)}>{label(o.status)}</StatusBadge>
                    <span className="erp-money tabular-nums">{o.finalAmount.toLocaleString(locale)}đ</span>
                    {o.trackingCode && <small className="ww-muted tabular-nums">{o.trackingCode}</small>}
                    <StatusBadge tone={o.isTicketWindowOpen ? "celestial" : "rose"}>
                      {o.isTicketWindowOpen ? copy("erpWindow48Open") : copy("erpWindow48Closed")}
                    </StatusBadge>
                  </li>
                ))}
              </ul>
            </div>
          )}
        </aside>
      )}

      <p className="ww-muted">
        {c.type === "ORDER_TICKET"
          ? copy("erp376")
          : copy("erp377")}
      </p>
      <ErpState {...messages} />
      <div
        ref={messageList}
        className="erp-messages"
        aria-label={copy("erp378")}
        onScroll={handleScroll}
      >
        {messages.data?.map((m) => (
          <article key={m.id} data-sender={m.senderType}>
            <small>
              {m.senderType === "CUSTOMER" ? copy("erpCustomerSender") : label(m.senderType)} ·{" "}
              {new Date(m.createdAt).toLocaleString(locale, {
                timeZone: "Asia/Ho_Chi_Minh",
              })}
            </small>
            <p>{m.body}</p>
            {m.attachments?.map((url, i) => (
              <a key={url} href={url} target="_blank" rel="noreferrer">
                {copy("erp379")}{" "}{i + 1} ↗{" "}
              </a>
            ))}
          </article>
        ))}
      </div>
      <ErpState error={form.error} />
      <form
        className="erp-form"
        onSubmit={(e) => {
          e.preventDefault();
          void form.run(async () => {
            const trimmed = requireTrimmed(body, "Vui lòng nhập nội dung phản hồi.", 5000);
            await staffApi.reply(c.id, { body: trimmed, attachments });
            setBody("");
            setAttachments([]);
            stickToBottom.current = true;
            messages.retry();
            saved();
            emitToast({ message: copy("erpToastReplySent"), tone: "celestial" });
          });
        }}
      >
        <div className="erp-canned-bar">
          <small className="ww-muted">{copy("erpCannedHint")}</small>
          <div className="erp-actions">
            {cannedList.map((tpl) => (
              <button
                key={tpl.code}
                type="button"
                className="erp-canned-chip"
                disabled={status === "CLOSED"}
                onClick={() => setBody((prev) => (prev && !prev.startsWith("/") ? `${prev}\n${tpl.text}` : tpl.text))}
              >
                {tpl.code}
              </button>
            ))}
            <button
              type="button"
              className="erp-canned-chip erp-canned-chip--gold"
              disabled={status === "CLOSED"}
              aria-expanded={showProductPicker}
              onClick={() => setShowProductPicker((v) => !v)}
            >
              + {copy("erpInsertProduct")}
            </button>
          </div>
          {matchingCanned.length > 0 && (
            <div className="erp-canned-menu" role="listbox" aria-label={copy("erpCannedHint")}>
              {matchingCanned.map((tpl) => (
                <button
                  key={tpl.code}
                  type="button"
                  className="erp-canned-option"
                  onClick={() => setBody(tpl.text)}
                >
                  <strong>{tpl.code}</strong>
                  <span>{tpl.label}</span>
                </button>
              ))}
            </div>
          )}
          {showProductPicker && (
            <div className="erp-product-picker">
              <input
                type="search"
                className="ww-input"
                placeholder={copy("erpInsertProductPlaceholder")}
                value={productQuery}
                onChange={(e) => setProductQuery(e.target.value)}
              />
              <ul className="erp-product-picker-list">
                {(productSearch.data ?? []).map((p) => {
                  const v = p.variants[0];
                  const title = locale === "vi" ? p.titleVi : p.titleEn || p.titleVi;
                  const priceText = v ? `${v.effectivePrice.toLocaleString(locale)}đ` : "";
                  const snippet = `${title}${priceText ? ` (${priceText})` : ""} — /san-pham/${p.slug}`;
                  return (
                    <li key={p.id}>
                      <button
                        type="button"
                        className="erp-canned-option"
                        onClick={() => {
                          setBody((prev) => (prev ? `${prev}\n${snippet}` : snippet));
                          setShowProductPicker(false);
                        }}
                      >
                        <strong>{title}</strong>
                        <span className="tabular-nums">{priceText}</span>
                      </button>
                    </li>
                  );
                })}
              </ul>
            </div>
          )}
        </div>
        <label>
          {copy("erp380")}<textarea
            className="ww-input"
            value={body}
            onChange={(e) => setBody(e.target.value)}
            required
            maxLength={5000}
            disabled={status === "CLOSED"}
          />
        </label>
        <label>
          {copy("erp381")}{" "}{remaining} {copy("erp382")}<input
            type="file"
            className="ww-input"
            accept="image/jpeg,image/png,image/webp,video/mp4,video/webm"
            disabled={
              form.busy ||
              remaining === 0 ||
              status === "CLOSED" ||
              !messages.data
            }
            onChange={(e) => {
              const file = e.target.files?.[0];
              if (!file) return;
              void form.run(async () => {
                if (remaining <= 0)
                  throw new AppError(
                    "ATTACHMENT_LIMIT_REACHED",
                    copy("erp383"),
                  );
                const signature = (
                  await supportApi.sign({
                    conversationId: c.id,
                    mimeType: file.type as MediaSignRequest["mimeType"],
                    sizeBytes: file.size,
                    purpose: "ticket",
                  })
                ).data;
                const url = await uploadSignedMedia(signature, file);
                setAttachments((a) => [...a, url]);
              });
              e.target.value = "";
            }}
          />
        </label>
        {attachments.map((url, i) => (
          <div className="erp-actions" key={url}>
            <a href={url} target="_blank" rel="noreferrer">
              {copy("erp384")}{" "}{i + 1} ↗
            </a>
            <Button
              variant="secondary"
              disabled={form.busy}
              onClick={() => setAttachments((a) => a.filter((x) => x !== url))}
            >
              {copy("erp385")}</Button>
          </div>
        ))}
        <Button
          type="submit"
          state={form.busy ? "loading" : "default"}
          disabled={status === "CLOSED" || !messages.data}
        >
          {copy("erp386")}</Button>
      </form>
    </section>
  );
}
function CustomerAssist({ id }: { id: string }) {
  const { t: copy } = useLocale();
  const customer = useResource(() => staffApi.customer(id), `customer:${id}`);
  const form = useAuthForm();
  const [address, setAddress] = useState("");
  return (
    <div className="erp-form">
      <ErpState {...customer} />
      {customer.data && (
        <form
          key={customer.data.data.id}
          className="erp-panel erp-form"
          onSubmit={(e) => {
            e.preventDefault();
            const d = new FormData(e.currentTarget);
            void form.run(async () => {
              const phone = optionalTrimmed(d.get("phone"));
              if (phone && !isValidPhone(phone)) failValidation("Số điện thoại VN phải gồm 10 số (03/05/07/08/09).");
              const birthday = optionalTrimmed(d.get("birthday"));
              if (birthday && (birthday < MIN_BIRTHDAY || birthday > todayVn())) failValidation("Ngày sinh không hợp lệ.");
              const base = {
                fullName: requireTrimmed(d.get("fullName"), "Vui lòng nhập họ và tên.", 255),
                phone,
                birthday,
                reason: requireTrimmed(d.get("reason"), "Vui lòng nhập lý do chỉnh sửa.", 1000),
              };
              const fields = address
                ? {
                    fullName: requireTrimmed(d.get("addressName"), "Vui lòng nhập tên người nhận.", 255),
                    phone: requireTrimmed(d.get("addressPhone"), "Vui lòng nhập số điện thoại nhận hàng.", 10),
                    province: requireTrimmed(d.get("province"), "Vui lòng nhập tỉnh/thành phố.", 255),
                    district: requireTrimmed(d.get("district"), "Vui lòng nhập quận/huyện.", 255),
                    ward: requireTrimmed(d.get("ward"), "Vui lòng nhập phường/xã.", 255),
                    street: requireTrimmed(d.get("street"), "Vui lòng nhập địa chỉ đường.", 255),
                  }
                : null;
              if (fields && !isValidPhone(fields.phone)) failValidation("Số điện thoại địa chỉ phải gồm 10 số (03/05/07/08/09).");
              await staffApi.updateCustomer(id, {
                ...base,
                ...(address === "new" && fields
                  ? {
                      address: {
                        ...fields,
                        ...(d.get("replace")
                          ? { replaceAddressId: String(d.get("replace")) }
                          : {}),
                      },
                    }
                  : address && fields
                    ? { addressId: address, addressPatch: fields }
                    : {}),
              });
              customer.retry();
              form.setSuccess(copy("erp389"));
              emitToast({ message: copy("erp389"), tone: "celestial" });
            });
          }}
        >
          <h3>{copy("erp390")}{" "}{customer.data.data.email}</h3>
          <Input
            label={copy("erp96")}
            name="fullName"
            defaultValue={customer.data.data.fullName}
            maxLength={255}
            required
          />
          <Input
            label={copy("erp97")}
            name="phone"
            type="tel"
            defaultValue={customer.data.data.phone ?? ""}
            pattern={PHONE_PATTERN}
            maxLength={10}
          />
          <Input
            label={copy("erp391")}
            name="birthday"
            type="date"
            min={MIN_BIRTHDAY}
            max={todayVn()}
            defaultValue={customer.data.data.birthday?.slice(0, 10) ?? ""}
          />
          <label>
            {copy("erp392")}{" "}{customer.data.data.addresses.length}{copy("erp393")}<select
              className="ww-input"
              value={address}
              onChange={(e) => setAddress(e.target.value)}
            >
              <option value="">{copy("erp394")}</option>
              {customer.data.data.addresses.map((a) => (
                <option key={a.id} value={a.id}>
                  {a.street}
                </option>
              ))}
              <option value="new">{copy("erp395")}</option>
            </select>
          </label>
          {address && (
            <div key={address} className="erp-form">
              {(
                [
                  "fullName",
                  "phone",
                  "province",
                  "district",
                  "ward",
                  "street",
                ] as const
              ).map((name, i) => (
                <Input
                  key={name}
                  name={
                    i === 0 ? "addressName" : i === 1 ? "addressPhone" : name
                  }
                  label={
                    [
                      copy("erp348"),
                      copy("erp396"),
                      copy("erp349"),
                      copy("erp350"),
                      copy("erp351"),
                      copy("erp397"),
                    ][i]
                  }
                  defaultValue={
                    customer.data?.data.addresses.find(
                      (a) => a.id === address,
                    )?.[name] ?? ""
                  }
                  maxLength={name === "phone" ? 10 : 255}
                  {...(name === "phone" ? { type: "tel", pattern: PHONE_PATTERN } : {})}
                  required
                />
              ))}
              {address === "new" &&
                customer.data.data.addresses.length >= 3 && (
                  <label>
                    {copy("erp398")}<select className="ww-input" name="replace" required>
                      <option value="">{copy("erp399")}</option>
                      {customer.data.data.addresses.map((a) => (
                        <option key={a.id} value={a.id}>
                          {a.street}
                        </option>
                      ))}
                    </select>
                  </label>
                )}
            </div>
          )}
          <Input
            label={copy("erp400")}
            name="reason"
            required
            maxLength={1000}
          />
          <ErpState error={form.error} />
          {form.success && <p role="status">{form.success}</p>}
          <Button type="submit" state={form.busy ? "loading" : "default"}>
            {copy("erp401")}</Button>
        </form>
      )}
    </div>
  );
}
