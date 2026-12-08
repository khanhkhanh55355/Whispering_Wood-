"use client";
import { useState } from "react";
import { adminApi } from "@/lib/api/admin.api";
import { useAdminResource } from "./useAdmin";
import { useAuthForm } from "@/features/staff/useErp";
import { ErpState, Pager } from "@/components/admin/ErpUi";
import { Button } from "@/components/ui/Button";
import { Input } from "@/components/ui/Input";
import { Modal } from "@/components/ui/Modal";
import type {
  UserProfile,
  AdminCreateAccountRequest,
  AdminUpdateAccountRequest,
} from "@/types/auth.types";
export function AccountsEditor({ group }: { group: "staff" | "customers" }) {
  const [page, setPage] = useState(1);
  const [selected, setSelected] = useState<UserProfile | "new" | null>(null);
  const api = adminApi[group];
  const list = useAdminResource(() => api.list({ page }), `${group}:${page}`);
  return (
    <section className="erp-form">
      <div className="erp-heading">
        <h2 className="text-2xl">
          {group === "staff" ? "Nhân sự nội bộ" : "Member & Loyalty VIP"}
        </h2>
        <Button onClick={() => setSelected("new")}>Tạo tài khoản</Button>
      </div>
      {group === "customers" && (
        <p>
          VIP tự nâng khi lifetimePoints ≥ 10.000; điều chỉnh điểm phải có lý do
          và không sửa hạng trực tiếp.
        </p>
      )}
      <ErpState {...list} />
      {list.data && (
        <>
          <div className="erp-table-wrap">
            <table className="erp-table">
              <thead>
                <tr>
                  <th>Tài khoản</th>
                  <th>Quyền / Hạng</th>
                  <th>Trạng thái</th>
                  <th>Điểm khả dụng / trọn đời</th>
                  <th>Thao tác</th>
                </tr>
              </thead>
              <tbody>
                {list.data.data.map((u) => (
                  <tr key={u.id}>
                    <td>
                      {u.fullName}
                      <br />
                      {u.email}
                    </td>
                    <td>
                      {u.role} · {u.tier}
                    </td>
                    <td>
                      {u.isDeleted
                        ? "Đã xóa"
                        : u.isSuspended
                          ? "Đã khóa"
                          : "Hoạt động"}
                      {u.mustChangePassword && " · Cần đổi mật khẩu"}
                    </td>
                    <td>
                      {u.availablePoints} / {u.lifetimePoints}
                    </td>
                    <td>
                      <Button
                        variant="secondary"
                        onClick={() => setSelected(u)}
                      >
                        Quản lý
                      </Button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
            {!list.data.data.length && (
              <p className="erp-panel">Chưa có tài khoản.</p>
            )}
          </div>
          <Pager
            page={page}
            onPage={setPage}
            total={list.data.meta?.total ?? 0}
          />
        </>
      )}
      {selected && (
        <AccountForm
          group={group}
          account={selected}
          close={() => setSelected(null)}
          saved={() => {
            setSelected(null);
            list.retry();
          }}
        />
      )}
    </section>
  );
}
function AccountForm({
  group,
  account,
  close,
  saved,
}: {
  group: "staff" | "customers";
  account: UserProfile | "new";
  close: () => void;
  saved: () => void;
}) {
  const u = account === "new" ? undefined : account;
  const form = useAuthForm();
  const [remove, setRemove] = useState(false);
  return (
    <Modal
      open
      title={u ? "Quản lý tài khoản" : "Tài khoản mới"}
      onClose={() => {
        if (!form.busy) close();
      }}
    >
      <form
        className="erp-form"
        onSubmit={(e) => {
          e.preventDefault();
          const d = new FormData(e.currentTarget);
          void form.run(async () => {
            if (!u) {
              const body: AdminCreateAccountRequest = {
                email: String(d.get("email")),
                fullName: String(d.get("name")),
                password: String(d.get("password")),
                ...(d.get("phone") ? { phone: String(d.get("phone")) } : {}),
                ...(group === "staff"
                  ? { role: d.get("role") as "STAFF" | "ADMIN" }
                  : {}),
              };
              await adminApi[group].create(body);
            } else {
              const reason = String(d.get("reason"));
              if (remove) await adminApi[group].delete(u.id, { reason });
              else {
                const body: AdminUpdateAccountRequest = {
                  email: String(d.get("email")),
                  fullName: String(d.get("name")),
                  phone: String(d.get("phone")) || null,
                  isSuspended: d.has("suspended"),
                  reason,
                  ...(d.get("password")
                    ? { password: String(d.get("password")) }
                    : {}),
                  ...(group === "staff"
                    ? { role: d.get("role") as "STAFF" | "ADMIN" }
                    : d.get("points")
                      ? { pointsAdjustment: Number(d.get("points")) }
                      : {}),
                };
                await adminApi[group].update(u.id, body);
              }
            }
            saved();
          });
        }}
      >
        <ErpState error={form.error} />
        <Input label="Họ tên" name="name" defaultValue={u?.fullName} required />
        <Input
          label="Email"
          name="email"
          type="email"
          defaultValue={u?.email}
          required
        />
        <Input
          label="SĐT"
          name="phone"
          type="tel"
          defaultValue={u?.phone ?? ""}
          pattern="0[35789][0-9]{8}"
        />
        <Input
          label={u ? "Mật khẩu mới (trống = giữ nguyên)" : "Mật khẩu tạm"}
          name="password"
          type="password"
          autoComplete="new-password"
          required={!u}
          hint="Tối thiểu 8 ký tự, có hoa, thường, số; tối đa 72 byte."
        />
        {group === "staff" && (
          <label>
            Quyền
            <select
              className="ww-input"
              name="role"
              defaultValue={u?.role ?? "STAFF"}
            >
              <option>STAFF</option>
              <option>ADMIN</option>
            </select>
          </label>
        )}
        {u && (
          <>
            <label>
              <span>
                <input
                  name="suspended"
                  type="checkbox"
                  defaultChecked={u.isSuspended}
                />{" "}
                Khóa tài khoản
              </span>
            </label>
            {group === "customers" && (
              <Input
                label="Điều chỉnh điểm (+ / −, trống = giữ nguyên)"
                name="points"
                type="number"
                step={1}
              />
            )}
            <Input
              label="Lý do bắt buộc · AuditLog"
              name="reason"
              required
              maxLength={1000}
            />
            <p>
              Mọi cập nhật thu hồi phiên hiện tại (tokenVersion). Reset mật khẩu
              nội bộ yêu cầu đổi lại khi đăng nhập. Không được khóa / xóa Admin
              hoạt động cuối.
            </p>
            <label>
              <span>
                <input
                  type="checkbox"
                  checked={remove}
                  onChange={(e) => setRemove(e.target.checked)}
                />{" "}
                Xác nhận xóa / ẩn danh tài khoản này
              </span>
            </label>
          </>
        )}
        <Button type="submit" state={form.busy ? "loading" : "default"}>
          {remove ? "Xóa tài khoản" : "Lưu tài khoản"}
        </Button>
      </form>
    </Modal>
  );
}
