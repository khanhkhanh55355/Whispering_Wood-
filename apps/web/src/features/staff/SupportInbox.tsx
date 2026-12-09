"use client";
import { useLocale } from "@/features/account/AppProviders";
import { useEffect, useState } from "react";
import { useAccount } from "@/features/account/AppProviders";
import { useResource, useAuthForm } from "./useErp";
import { staffApi } from "@/lib/api/staff.api";
import { supportApi } from "@/lib/api/support.api";
import { uploadSignedMedia, AppError } from "@/lib/api/client";
import { ErpHeading, ErpState, Pager } from "@/components/admin/ErpUi";
import { AuditLogTable } from "@/components/admin/AuditLogTable";
import { Button } from "@/components/ui/Button";
import { Input } from "@/components/ui/Input";
import type {
  StaffConversation,
  SupportMessage,
  SupportType,
  TicketStatus,
  MediaSignRequest,
} from "@/types/support.types";
export function SupportInbox() {
  const { t: copy, label } = useLocale();
  const { user } = useAccount();
  const [page, setPage] = useState(1);
  const [type, setType] = useState<SupportType>();
  const [status, setStatus] = useState<TicketStatus>();
  const [selected, setSelected] = useState<StaffConversation | null>(null);
  const list = useResource(
    () => staffApi.conversations({ page, type, status }),
    `inbox:${user?.id}:${page}:${type}:${status}`,
    user?.role === "STAFF",
  );
  const retry = list.retry;
  useEffect(() => {
    if (user?.role !== "STAFF") return;
    const timer = setInterval(retry, 5000);
    return () => clearInterval(timer);
  }, [user?.role, retry]);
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
      <div className="erp-actions">
        <label>
          {copy("erp370")}<select
            className="ww-input"
            value={type ?? ""}
            onChange={(e) => {
              setType((e.target.value as SupportType) || undefined);
              setPage(1);
            }}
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
            onChange={(e) => {
              setStatus((e.target.value as TicketStatus) || undefined);
              setPage(1);
            }}
          >
            <option value="">{copy("erp332")}</option>
            {["OPEN", "IN_PROGRESS", "RESOLVED", "CLOSED"].map((s) => (
              <option key={s} value={s}>{label(s)}</option>
            ))}
          </select>
        </label>
        <Button variant="secondary" onClick={list.retry}>
          {copy("erp334")}</Button>
      </div>
      <ErpState {...list} />
      <div className="erp-grid">
        <section className="erp-form">
          {list.data?.data.map((c) => (
            <button
              className={`erp-panel text-left ${selected?.id === c.id ? "erp-selected" : ""}`}
              key={c.id}
              onClick={() => setSelected(c)}
              aria-pressed={selected?.id === c.id}
            >
              <strong>
                {c.ticketCode ?? copy("erp371")} · {label(c.status)}
              </strong>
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
          {list.data && !list.data.data.length && (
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
  const [attachments, setAttachments] = useState<string[]>([]);
  const [body, setBody] = useState("");
  const [edit, setEdit] = useState(false);
  const form = useAuthForm();
  const messages = useResource(() => ticketMessages(c.id), `messages:${c.id}`);
  const retry = messages.retry;
  useEffect(() => {
    const timer = setInterval(retry, 5000);
    return () => clearInterval(timer);
  }, [retry]);
  const used =
    messages.data?.reduce((n, m) => n + (m.attachments?.length ?? 0), 0) ?? 0;
  const remaining =
    c.type === "ORDER_TICKET"
      ? Math.max(0, 5 - used - attachments.length)
      : 5 - attachments.length;
  return (
    <section className="erp-panel erp-form">
      <h2>
        {c.ticketCode ?? copy("erp371")} · {c.displayName}
      </h2>
      <p>
        {c.type === "ORDER_TICKET"
          ? copy("erp376")
          : copy("erp377")}
      </p>
      <ErpState {...messages} />
      <div className="erp-messages" aria-label={copy("erp378")}>
        {messages.data?.map((m) => (
          <article key={m.id}>
            <small>
              {label(m.senderType)} ·{" "}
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
            await staffApi.reply(c.id, { body, attachments });
            setBody("");
            setAttachments([]);
            messages.retry();
            saved();
          });
        }}
      >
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
      <form
        className="erp-actions"
        onSubmit={(e) => {
          e.preventDefault();
          const d = new FormData(e.currentTarget);
          void form.run(async () => {
            const next = d.get("status") as TicketStatus;
            await staffApi.updateConversation(c.id, { status: next });
            setStatus(next);
            saved();
          });
        }}
      >
        <label>
          {copy("erp74")}<select className="ww-input" name="status" defaultValue={status}>
            {["OPEN", "IN_PROGRESS", "RESOLVED", "CLOSED"].map((s) => (
              <option key={s} value={s}>{label(s)}</option>
            ))}
          </select>
        </label>
        <Button type="submit" disabled={form.busy}>
          {copy("erp387")}</Button>
      </form>
      {c.customer && (
        <Button variant="secondary" onClick={() => setEdit(!edit)}>
          {copy("erp388")}</Button>
      )}
      {edit && c.customer && <CustomerAssist id={c.customer.id} />}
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
              const base = {
                fullName: String(d.get("fullName")),
                phone: String(d.get("phone")) || null,
                birthday: String(d.get("birthday")) || null,
                reason: String(d.get("reason")),
              };
              const fields = {
                fullName: String(d.get("addressName")),
                phone: String(d.get("addressPhone")),
                province: String(d.get("province")),
                district: String(d.get("district")),
                ward: String(d.get("ward")),
                street: String(d.get("street")),
              };
              await staffApi.updateCustomer(id, {
                ...base,
                ...(address === "new"
                  ? {
                      address: {
                        ...fields,
                        ...(d.get("replace")
                          ? { replaceAddressId: String(d.get("replace")) }
                          : {}),
                      },
                    }
                  : address
                    ? { addressId: address, addressPatch: fields }
                    : {}),
              });
              customer.retry();
              form.setSuccess(copy("erp389"));
            });
          }}
        >
          <h3>{copy("erp390")}{" "}{customer.data.data.email}</h3>
          <Input
            label={copy("erp96")}
            name="fullName"
            defaultValue={customer.data.data.fullName}
            required
          />
          <Input
            label={copy("erp97")}
            name="phone"
            defaultValue={customer.data.data.phone ?? ""}
            pattern="0[35789][0-9]{8}"
          />
          <Input
            label={copy("erp391")}
            name="birthday"
            type="date"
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
