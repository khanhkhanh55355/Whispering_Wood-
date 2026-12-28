"use client";
import { useAccount, useLocale } from "@/features/account/AppProviders";
import { useState, useRef, type MouseEvent } from "react";
import { ChevronRight } from "lucide-react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { adminApi } from "@/lib/api/admin.api";
import { formatDate } from "@/lib/format";
import { useAdminResource } from "./useAdmin";
import { useAuthForm } from "@/features/staff/useErp";
import { validPassword } from "@/features/account/useAuthForm";
import { MAX_INT, PHONE_PATTERN, failValidation, isValidEmail, isValidPhone, optionalTrimmed, requireTrimmed } from "@/lib/validation";
import {
  ErpHeading,
  ErpState,
  ErpTabs,
  Pager,
  StatusBadge,
} from "@/components/admin/ErpUi";
import { Button } from "@/components/ui/Button";
import { Input } from "@/components/ui/Input";
import { Modal } from "@/components/ui/Modal";
import type {
  UserProfile,
  AdminCreateAccountRequest,
  AdminUpdateAccountRequest,
} from "@/types/auth.types";

type AccountsTab = "customers" | "staff";
const ACCOUNTS_TABS: AccountsTab[] = ["customers", "staff"];

export function AccountsPage() {
  const { t: copy } = useLocale();
  const params = useSearchParams();
  const router = useRouter();
  const path = usePathname();
  const tabParam = params.get("tab");
  const activeTab: AccountsTab =
    tabParam && ACCOUNTS_TABS.includes(tabParam as AccountsTab)
      ? (tabParam as AccountsTab)
      : "customers";
  const selectTab = (nextTab: AccountsTab) => {
    const next = new URLSearchParams(params.toString());
    if (nextTab === "customers") next.delete("tab");
    else next.set("tab", nextTab);
    const qs = next.toString();
    router.replace(qs ? `${path}?${qs}` : path, { scroll: false });
  };
  return (
    <>
      <ErpHeading title={copy("erpAccountsTitle")} />
      <ErpTabs
        label={copy("erpTabAria")}
        active={activeTab}
        onSelect={selectTab}
        tabs={[
          { key: "customers", label: copy("erpPromoTabMembers") },
          { key: "staff", label: copy("erpSettingsTabStaff") },
        ]}
      />
      <AccountsEditor key={activeTab} group={activeTab} />
    </>
  );
}

export function AccountsEditor({ group }: { group: "staff" | "customers" }) {
  const { t: copy, label, locale } = useLocale();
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
                  <th>{group === "staff" ? copy("erp101") : copy("erp85")}</th>
                  <th>{copy("erp74")}</th>
                  {group === "customers" && <th>{copy("erp86")}</th>}
                  <th>{copy("erp75")}</th>
                </tr>
              </thead>
              <tbody>
                {list.data.data.map((u) => (
                  <tr
                    key={u.id}
                    data-clickable="true"
                    onClick={(event: MouseEvent<HTMLTableRowElement>) => {
                      if (event.target instanceof Element && event.target.closest("a, button, input, select, textarea, label, [role='button']")) return;
                      if (window.getSelection()?.toString()) return;
                      setSelected(u);
                    }}
                  >
                    <td>
                      <span className="erp-row-code">
                        <span>{u.fullName}</span>
                        <ChevronRight size={14} className="erp-row-affordance" aria-hidden="true" />
                      </span>
                      <br />
                      {u.email}
                    </td>
                    <td>
                      {group === "customers" ? (
                        <>
                          {label(u.role)}
                          <br />
                          <span className="ww-muted">{label(u.tier)}</span>
                        </>
                      ) : (
                        label(u.role)
                      )}
                    </td>
                    <td>
                      <div className="erp-status-stack">
                        <StatusBadge
                          tone={
                            u.isDeleted || u.isSuspended
                              ? "error"
                              : u.deletionScheduledAt
                                ? "gold"
                                : "neutral"
                          }
                        >
                          {u.isDeleted
                            ? copy("erp87")
                            : u.deletionScheduledAt
                              ? `${copy("erpPendingDeletion")} (${formatDate(u.deletionScheduledAt, locale)})`
                              : u.isSuspended
                                ? copy("erp88")
                                : copy("erp89")}
                        </StatusBadge>
                        {u.mustChangePassword && (
                          <StatusBadge tone="gold">
                            {copy("erpMustChangePassword")}
                          </StatusBadge>
                        )}
                        {group === "staff" && u.totpEnabled && (
                          <StatusBadge tone="neutral">
                            {copy("erpTotpBadgeOn")}
                          </StatusBadge>
                        )}
                      </div>
                    </td>
                    {group === "customers" && (
                      <td>
                        {u.availablePoints} / {u.lifetimePoints}
                      </td>
                    )}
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
  const { t: copy, locale } = useLocale();
  const { user: actor } = useAccount();
  const u = account === "new" ? undefined : account;
  const form = useAuthForm();
  const [remove, setRemove] = useState(false);
  const formRef = useRef<HTMLFormElement>(null);
  const handleRestore = () => {
    if (!u || group !== "customers") return;
    const rawReason = formRef.current ? new FormData(formRef.current).get("reason") : "";
    void form.run(async () => {
      const reason = requireTrimmed(rawReason, "Vui lòng nhập lý do thao tác.", 1000);
      await adminApi.customers.restore(u.id, { reason });
      saved();
    });
  };
  const handleResetTotp = () => {
    if (!u || group !== "staff") return;
    const rawReason = formRef.current ? new FormData(formRef.current).get("reason") : "";
    void form.run(async () => {
      const reason = requireTrimmed(rawReason, "Vui lòng nhập lý do thao tác.", 1000);
      await adminApi.staff.resetTotp(u.id, { reason });
      saved();
    });
  };
  return (
    <Modal
      open
      title={u ? copy("erp94") : copy("erp95")}
      onClose={() => {
        if (!form.busy) close();
      }}
    >
      <form
        ref={formRef}
        className="erp-form"
        onSubmit={(e) => {
          e.preventDefault();
          const d = new FormData(e.currentTarget);
          void form.run(async () => {
            if (!u) {
              const email = requireTrimmed(d.get("email"), "Vui lòng nhập email.", 254).toLowerCase();
              if (!isValidEmail(email)) failValidation("Email không đúng định dạng.");
              const fullName = requireTrimmed(d.get("name"), "Vui lòng nhập họ và tên.", 255);
              const password = String(d.get("password") ?? "");
              if (!validPassword(password)) failValidation(copy("passwordInvalid"));
              const phone = optionalTrimmed(d.get("phone"));
              if (phone && !isValidPhone(phone)) failValidation("Số điện thoại VN phải gồm 10 số (03/05/07/08/09).");
              const body: AdminCreateAccountRequest = {
                email,
                fullName,
                password,
                ...(phone ? { phone } : {}),
                ...(group === "staff"
                  ? { role: d.get("role") as "STAFF" | "ADMIN" }
                  : {}),
              };
              await adminApi[group].create(body);
            } else {
              const reason = requireTrimmed(d.get("reason"), "Vui lòng nhập lý do thao tác.", 1000);
              if (remove) await adminApi[group].delete(u.id, { reason });
              else {
                const email = requireTrimmed(d.get("email"), "Vui lòng nhập email.", 254).toLowerCase();
                if (!isValidEmail(email)) failValidation("Email không đúng định dạng.");
                const fullName = requireTrimmed(d.get("name"), "Vui lòng nhập họ và tên.", 255);
                const phone = optionalTrimmed(d.get("phone"));
                if (phone && !isValidPhone(phone)) failValidation("Số điện thoại VN phải gồm 10 số (03/05/07/08/09).");
                const password = String(d.get("password") ?? "");
                if (password && !validPassword(password)) failValidation(copy("passwordInvalid"));
                const rawPoints = String(d.get("points") ?? "").trim();
                const pointsAdjustment = rawPoints ? Number(rawPoints) : undefined;
                if (pointsAdjustment !== undefined) {
                  const nextPoints = u.availablePoints + pointsAdjustment;
                  if (!Number.isInteger(pointsAdjustment) || nextPoints < 0 || nextPoints > MAX_INT) {
                    failValidation(`Điều chỉnh điểm phải giữ số dư trong khoảng 0–${MAX_INT}.`);
                  }
                }
                const body: AdminUpdateAccountRequest = {
                  email,
                  fullName,
                  phone,
                  isSuspended: d.has("suspended"),
                  reason,
                  ...(password ? { password } : {}),
                  ...(group === "staff"
                    ? { role: d.get("role") as "STAFF" | "ADMIN" }
                    : pointsAdjustment !== undefined
                      ? { pointsAdjustment }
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
        <Input label={copy("erp96")} name="name" defaultValue={u?.fullName} maxLength={255} required />
        <Input
          label={copy('email')}
          name="email"
          type="email"
          defaultValue={u?.email}
          maxLength={254}
          required
        />
        <Input
          label={copy("erp97")}
          name="phone"
          type="tel"
          defaultValue={u?.phone ?? ""}
          pattern={PHONE_PATTERN}
          maxLength={10}
        />
        <Input
          label={u ? copy("erp98") : copy("erp99")}
          name="password"
          type="password"
          autoComplete="new-password"
          maxLength={72}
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
                min={-u.availablePoints}
                max={MAX_INT - u.availablePoints}
                step={1}
              />
            )}
            <Input
              label={copy("erp106")}
              name="reason"
              required
              maxLength={1000}
            />
            {group === "customers" && u.deletionScheduledAt && (
              <div className="erp-panel">
                <p>
                  {copy("erpRestoreHint").replace(
                    "{date}",
                    formatDate(u.deletionScheduledAt, locale),
                  )}
                </p>
                <Button
                  type="button"
                  variant="secondary"
                  state={form.busy ? "loading" : "default"}
                  onClick={handleRestore}
                >
                  {copy("erpRestoreAccount")}
                </Button>
              </div>
            )}
            {group === "staff" && u.totpEnabled && actor?.id !== u.id && (
              <div className="erp-panel">
                <p>{copy("erpTotpResetHint")}</p>
                <Button
                  type="button"
                  variant="secondary"
                  state={form.busy ? "loading" : "default"}
                  onClick={handleResetTotp}
                >
                  {copy("erpTotpReset")}
                </Button>
              </div>
            )}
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
