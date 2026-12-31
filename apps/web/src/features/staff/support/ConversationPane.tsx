"use client";
import Link from "next/link";
import { staffApi } from "@/lib/api/staff.api";
import { supportApi } from "@/lib/api/support.api";
import { uploadSignedMedia, AppError } from "@/lib/api/client";
import { ErpState, StatusBadge, orderStatusTone } from "@/components/admin/ErpUi";
import { Button } from "@/components/ui/Button";
import { emitToast } from "@/lib/toast";
import { requireTrimmed } from "@/lib/validation";
import type { StaffConversation, MediaSignRequest } from "@/types/support.types";
import { CustomerAssist } from "./CustomerAssistSidebar";
import { useConversation } from "./useConversation";
import { ConversationHeader } from "./ConversationHeader";
import { SupportMessageBody } from "@/components/support/SupportMessageBody";
export function Conversation({
  conversation: c,
  saved,
  onClose,
}: {
  conversation: StaffConversation;
  saved: () => void;
  onClose?: () => void;
}) {
  const {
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
    matchingCanned,
    messageList,
    stickToBottom,
    handleScroll,
    remaining,
  } = useConversation({ conversation: c, saved });
  const submitReply = () => {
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
  };
  return (
    <section className="erp-panel erp-conv-pane">
      {context360.data?.isIdentityVerified === false && (
        <p className="ww-error erp-conv-warning" role="alert">
          {copy("guestIdentityWarning")}
        </p>
      )}
      <ConversationHeader
        c={c}
        saved={saved}
        copy={copy}
        label={label}
        locale={locale}
        status={status}
        setStatus={setStatus}
        statusDraft={statusDraft}
        setStatusDraft={setStatusDraft}
        edit={edit}
        setEdit={setEdit}
        form={form}
        onClose={onClose}
      />

      {edit && c.customer && (
        <div className="erp-conv-assist-wrap">
          <CustomerAssist id={c.customer.id} />
        </div>
      )}

      {context360.data && (
        <aside className="erp-customer-360" aria-label={copy("erpCustomer360")}>
          <div className="erp-360-summary">
            <div className="erp-actions">
              <strong>{copy("erpCustomer360")}</strong>
              {context360.data.customer ? (
                <>
                  <StatusBadge
                    tone={context360.data.customer.tier === "VIP" ? "gold" : "celestial"}
                  >
                    {label(context360.data.customer.tier)}
                  </StatusBadge>
                  <span className="ww-muted tabular-nums">
                    {context360.data.customer.availablePoints} {copy("points")}
                  </span>
                </>
              ) : (
                <span className="ww-muted">
                  {context360.data.guestContact ?? copy("erpCustomerSender")}
                </span>
              )}
            </div>
            <div className="erp-360-stats tabular-nums">
              <span>
                {copy("erpCustomerOrdersCount")}: <strong>{context360.data.totalOrders}</strong>
              </span>
              <span>
                {copy("erpCustomerLtv")}:{" "}
                <strong className="erp-money">
                  {context360.data.totalSpent.toLocaleString(locale)}đ
                </strong>
              </span>
            </div>
          </div>
          {context360.data.recentOrders.length > 0 && (
            <div className="erp-360-orders">
              <small className="ww-muted">{copy("erpCustomerRecentOrders")}</small>
              <ul>
                {context360.data.recentOrders.map((o) => (
                  <li key={o.id}>
                    <Link
                      className="ww-text-link tabular-nums"
                      href={`/admin/don-hang?q=${encodeURIComponent(o.orderCode)}`}
                    >
                      {o.orderCode} ↗
                    </Link>
                    <StatusBadge tone={orderStatusTone(o.status)}>{label(o.status)}</StatusBadge>
                    <span className="erp-money tabular-nums">
                      {o.finalAmount.toLocaleString(locale)}đ
                    </span>
                    {o.trackingCode && (
                      <small className="ww-muted tabular-nums">{o.trackingCode}</small>
                    )}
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
            <SupportMessageBody body={m.body} openInNewTab />
            {m.attachments?.map((url, i) => (
              <a key={url} href={url} target="_blank" rel="noreferrer">
                {copy("erp379")} {i + 1} ↗{" "}
              </a>
            ))}
          </article>
        ))}
      </div>
      <ErpState error={form.error} />
      <form
        className="erp-form erp-conv-composer"
        onSubmit={(e) => {
          e.preventDefault();
          submitReply();
        }}
      >
        <div className="erp-canned-bar">
          <div className="erp-actions">
            {cannedList.map((tpl) => (
              <button
                key={tpl.code}
                type="button"
                className="erp-canned-chip"
                disabled={status === "CLOSED"}
                title={tpl.label}
                onClick={() =>
                  setBody((prev) =>
                    prev && !prev.startsWith("/") ? `${prev}\n${tpl.text}` : tpl.text,
                  )
                }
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
            <small className="ww-muted erp-conv-quota-note">
              {c.type === "ORDER_TICKET" ? copy("erp376") : copy("erp377")}
            </small>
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
        {attachments.length > 0 && (
          <div className="erp-actions">
            {attachments.map((url, i) => (
              <div className="erp-actions" key={url}>
                <a href={url} target="_blank" rel="noreferrer" className="ww-text-link">
                  {copy("erp384")} {i + 1} ↗
                </a>
                <Button
                  variant="secondary"
                  disabled={form.busy}
                  onClick={() => setAttachments((a) => a.filter((x) => x !== url))}
                >
                  {copy("erp385")}
                </Button>
              </div>
            ))}
          </div>
        )}
        <label className="erp-conv-reply-field">
          <span className="ww-muted">{copy("erp380")}</span>
          <textarea
            className="ww-input erp-conv-textarea"
            value={body}
            placeholder={copy("erpCannedHint")}
            onChange={(e) => setBody(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing && status !== "CLOSED" && messages.data && !form.busy) {
                e.preventDefault();
                submitReply();
              }
            }}
            required
            maxLength={5000}
            disabled={status === "CLOSED"}
          />
        </label>
        <div className="erp-conv-composer-foot">
          <label className="erp-conv-attach-label">
            <span>
              {copy("erp381")} {remaining} {copy("erp382")}
            </span>
            <input
              type="file"
              className="ww-input"
              accept="image/jpeg,image/png,image/webp,video/mp4,video/webm"
              disabled={form.busy || remaining === 0 || status === "CLOSED" || !messages.data}
              onChange={(e) => {
                const file = e.target.files?.[0];
                if (!file) return;
                void form.run(async () => {
                  if (file.size > (file.type.startsWith("image/") ? 10 : 50) * 1024 * 1024) throw new AppError("FILE_TOO_LARGE", copy("attachmentHint"));
                  if (remaining <= 0) throw new AppError("ATTACHMENT_LIMIT_REACHED", copy("erp383"));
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
          <Button
            type="submit"
            state={form.busy ? "loading" : "default"}
            disabled={status === "CLOSED" || !messages.data}
          >
            {copy("erp386")}
          </Button>
        </div>
      </form>
    </section>
  );
}
