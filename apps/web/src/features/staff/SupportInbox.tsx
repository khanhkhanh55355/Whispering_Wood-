"use client";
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
        <ErpHeading title="CSKH & Audit Log" />
        <p className="erp-panel">
          Live Chat, Ticket và sửa hộ Member thuộc tài khoản STAFF riêng. Admin
          xem nhật ký thao tác tại đây.
        </p>
        <AuditLogTable />
      </>
    );
  return (
    <>
      <ErpHeading title="CSKH 2 lớp · Live Chat & Ticket" />
      <div className="erp-actions">
        <label>
          Loại
          <select
            className="ww-input"
            value={type ?? ""}
            onChange={(e) => {
              setType((e.target.value as SupportType) || undefined);
              setPage(1);
            }}
          >
            <option value="">Tất cả</option>
            <option>LIVE_CHAT</option>
            <option>ORDER_TICKET</option>
          </select>
        </label>
        <label>
          Trạng thái
          <select
            className="ww-input"
            value={status ?? ""}
            onChange={(e) => {
              setStatus((e.target.value as TicketStatus) || undefined);
              setPage(1);
            }}
          >
            <option value="">Tất cả</option>
            {["OPEN", "IN_PROGRESS", "RESOLVED", "CLOSED"].map((s) => (
              <option key={s}>{s}</option>
            ))}
          </select>
        </label>
        <Button variant="secondary" onClick={list.retry}>
          Làm mới
        </Button>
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
                {c.ticketCode ?? "Live Chat"} · {c.status}
              </strong>
              <p>
                {c.displayName} · {c.subject ?? c.contextProduct?.titleVi}
              </p>
              <p>{c.lastMessage?.body}</p>
              {c.type === "ORDER_TICKET" && (
                <p>
                  {c.order?.orderCode} ·{" "}
                  {c.isTicketWindowOpen
                    ? "Trong 48h"
                    : "Ngoài cửa sổ tạo Ticket 48h"}
                </p>
              )}
            </button>
          ))}
          {list.data && !list.data.data.length && (
            <p className="erp-panel">Chưa có hội thoại phù hợp.</p>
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
            Chọn hội thoại để trả lời hoặc sửa hộ Member.
          </p>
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
        {c.ticketCode ?? "Live Chat"} · {c.displayName}
      </h2>
      <p>
        {c.type === "ORDER_TICKET"
          ? "Ticket đã tạo có thể tiếp tục trao đổi sau 48h cho đến khi đóng. Giới hạn tổng 5 tệp toàn Ticket."
          : "Live Chat: tối đa 5 tệp mỗi tin nhắn."}
      </p>
      <ErpState {...messages} />
      <div className="erp-messages" aria-label="Lịch sử hội thoại">
        {messages.data?.map((m) => (
          <article key={m.id}>
            <small>
              {m.senderType} ·{" "}
              {new Date(m.createdAt).toLocaleString("vi-VN", {
                timeZone: "Asia/Ho_Chi_Minh",
              })}
            </small>
            <p>{m.body}</p>
            {m.attachments?.map((url, i) => (
              <a key={url} href={url} target="_blank" rel="noreferrer">
                Tệp {i + 1} ↗{" "}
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
          Trả lời
          <textarea
            className="ww-input"
            value={body}
            onChange={(e) => setBody(e.target.value)}
            required
            maxLength={5000}
            disabled={status === "CLOSED"}
          />
        </label>
        <label>
          Đính kèm · còn {remaining} tệp
          <input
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
                    "Đã đủ 5 tệp.",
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
              Tệp chờ gửi {i + 1} ↗
            </a>
            <Button
              variant="secondary"
              disabled={form.busy}
              onClick={() => setAttachments((a) => a.filter((x) => x !== url))}
            >
              Bỏ tệp
            </Button>
          </div>
        ))}
        <Button
          type="submit"
          state={form.busy ? "loading" : "default"}
          disabled={status === "CLOSED" || !messages.data}
        >
          Gửi trả lời
        </Button>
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
          Trạng thái
          <select className="ww-input" name="status" defaultValue={status}>
            {["OPEN", "IN_PROGRESS", "RESOLVED", "CLOSED"].map((s) => (
              <option key={s}>{s}</option>
            ))}
          </select>
        </label>
        <Button type="submit" disabled={form.busy}>
          Lưu trạng thái
        </Button>
      </form>
      {c.customer && (
        <Button variant="secondary" onClick={() => setEdit(!edit)}>
          Sửa hộ Member
        </Button>
      )}
      {edit && c.customer && <CustomerAssist id={c.customer.id} />}
    </section>
  );
}
function CustomerAssist({ id }: { id: string }) {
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
              form.setSuccess("Đã lưu sửa hộ và AuditLog.");
            });
          }}
        >
          <h3>Sửa hộ hồ sơ · {customer.data.data.email}</h3>
          <Input
            label="Họ tên"
            name="fullName"
            defaultValue={customer.data.data.fullName}
            required
          />
          <Input
            label="SĐT"
            name="phone"
            defaultValue={customer.data.data.phone ?? ""}
            pattern="0[35789][0-9]{8}"
          />
          <Input
            label="Ngày sinh"
            name="birthday"
            type="date"
            defaultValue={customer.data.data.birthday?.slice(0, 10) ?? ""}
          />
          <label>
            Sổ địa chỉ ({customer.data.data.addresses.length}/3)
            <select
              className="ww-input"
              value={address}
              onChange={(e) => setAddress(e.target.value)}
            >
              <option value="">Không sửa địa chỉ</option>
              {customer.data.data.addresses.map((a) => (
                <option key={a.id} value={a.id}>
                  {a.street}
                </option>
              ))}
              <option value="new">Thêm địa chỉ mới</option>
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
                      "Tên người nhận",
                      "SĐT nhận hàng",
                      "Tỉnh / Thành",
                      "Quận / Huyện",
                      "Phường / Xã",
                      "Đường / Số nhà",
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
                    Chọn địa chỉ cũ để thay thế
                    <select className="ww-input" name="replace" required>
                      <option value="">Chọn 1 địa chỉ</option>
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
            label="Lý do · AuditLog"
            name="reason"
            required
            maxLength={1000}
          />
          <ErpState error={form.error} />
          {form.success && <p role="status">{form.success}</p>}
          <Button type="submit" state={form.busy ? "loading" : "default"}>
            Lưu sửa hộ
          </Button>
        </form>
      )}
    </div>
  );
}
