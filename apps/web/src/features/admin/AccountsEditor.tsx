"use client";
import { useLocale } from "@/features/account/AppProviders";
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
  const { t: copy, label } = useLocale();
  const [page, setPage] = useState(1);
  const [selected, setSelected] = useState<UserProfile | "new" | null>(null);
  const api = adminApi[group];
  const list = useAdminResource(() => api.list({ page }), `${group}:${page}`);
  return (
    <section className="erp-form">
      <div className="erp-heading">
        <h2 className="text-2xl">
          {group === "staff" ? copy("erp81") : copy("memberRewards")}
        </h2>
        <Button onClick={() => setSelected("new")}>{copy("erp82")}</Button>
      </div>
      {group === "customers" && (
        <p>
          {copy("erp83")}</p>
      )}
      <ErpState {...list} />
      {list.data && (
        <>
          <div className="erp-table-wrap">
            <table className="erp-table">
              <thead>
                <tr>
                  <th>{copy("erp84")}</th>
                  <th>{copy("erp85")}</th>
                  <th>{copy("erp74")}</th>
                  <th>{copy("erp86")}</th>
                  <th>{copy("erp75")}</th>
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
                      {label(u.role)} · {label(u.tier)}
                    </td>
                    <td>
                      {u.isDeleted
                        ? copy("erp87")
                        : u.isSuspended
                          ? copy("erp88")
                          : copy("erp89")}
                      {u.mustChangePassword && copy("erp90")}
                    </td>
                    <td>
                      {u.availablePoints} / {u.lifetimePoints}
                    </td>
                    <td>
                      <Button
                        variant="secondary"
                        onClick={() => setSelected(u)}
                      >
                        {copy("erp92")}</Button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
            {!list.data.data.length && (
              <p className="erp-panel">{copy("erp93")}</p>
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
  const { t: copy } = useLocale();
  const u = account === "new" ? undefined : account;
  const form = useAuthForm();
  const [remove, setRemove] = useState(false);
  return (
    <Modal
      open
      title={u ? copy("erp94") : copy("erp95")}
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
        <Input label={copy("erp96")} name="name" defaultValue={u?.fullName} required />
        <Input
          label={copy('email')}
          name="email"
          type="email"
          defaultValue={u?.email}
          required
        />
        <Input
          label={copy("erp97")}
          name="phone"
          type="tel"
          defaultValue={u?.phone ?? ""}
          pattern="0[35789][0-9]{8}"
        />
        <Input
          label={u ? copy("erp98") : copy("erp99")}
          name="password"
          type="password"
          autoComplete="new-password"
          required={!u}
          hint={copy("erp100")}
        />
        {group === "staff" && (
          <label>
            {copy("erp101")}<select
              className="ww-input"
              name="role"
              defaultValue={u?.role ?? "STAFF"}
            >
              <option value="STAFF">{copy("erp102")}</option>
              <option value="ADMIN">{copy("erp103")}</option>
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
                {copy("erp104")}</span>
            </label>
            {group === "customers" && (
              <Input
                label={copy("erp105")}
                name="points"
                type="number"
                step={1}
              />
            )}
            <Input
              label={copy("erp106")}
              name="reason"
              required
              maxLength={1000}
            />
            <p>
              {copy("erp107")}</p>
            <label>
              <span>
                <input
                  type="checkbox"
                  checked={remove}
                  onChange={(e) => setRemove(e.target.checked)}
                />{" "}
                {copy("erp108")}</span>
            </label>
          </>
        )}
        <Button type="submit" state={form.busy ? "loading" : "default"}>
          {remove ? copy("erp109") : copy("erp110")}
        </Button>
      </form>
    </Modal>
  );
}
