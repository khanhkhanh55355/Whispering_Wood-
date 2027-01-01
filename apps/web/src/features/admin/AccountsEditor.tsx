"use client";
import Link from "next/link";
import { useAccount, useLocale } from "@/features/account/AppProviders";
import { useEffect, useState, useRef, type MouseEvent } from "react";
import { ChevronRight } from "lucide-react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { adminApi } from "@/lib/api/admin.api";
import { formatDate } from "@/lib/format";
import { useAdminResource } from "./useAdmin";
import { useAuthForm } from "@/features/staff/useErp";
import { validPassword } from "@/features/account/useAuthForm";
import { emitToast } from "@/lib/toast";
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
import { BoneSkeleton } from "@/components/ui/BoneSkeleton";
import { ErpTableFixture } from "@/components/ui/SkeletonFixtures";
import type {
  UserProfile,
  AdminCreateAccountRequest,
  AdminUpdateAccountRequest,
} from "@/types/auth.types";
import type { AdminAccountsQuery } from "@/types/admin.types";

type AccountsTab = "customers" | "staff";
const ACCOUNTS_TABS: AccountsTab[] = ["customers", "staff"];

export function AccountsPage() {
  const { t: copy } = useLocale();
  const params = useSearchParams();
  const router = useRouter();
  const path = usePathname();
  const tabParam = params.get("tab");
  const initialQ = params.get("q") ?? "";
  const activeTab: AccountsTab =
    tabParam && ACCOUNTS_TABS.includes(tabParam as AccountsTab)
      ? (tabParam as AccountsTab)
      : "customers";
  const selectTab = (nextTab: AccountsTab) => {
    const next = new URLSearchParams(params.toString());
    if (nextTab === "customers") next.delete("tab");
    else next.set("tab", nextTab);
    next.delete("q");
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
      <AccountsEditor key={activeTab} group={activeTab} initialQuery={initialQ} />
    </>
  );
}

export function AccountsEditor({
  group,
  initialQuery = "",
}: {
  group: "staff" | "customers";
  initialQuery?: string;
}) {
  const { t: copy, label, locale } = useLocale();
  const [page, setPage] = useState(1);
  const [qDraft, setQDraft] = useState(initialQuery);
  const [q, setQ] = useState(initialQuery);
  const [tier, setTier] = useState<"" | "STANDARD" | "VIP">("");
  const [status, setStatus] = useState<"" | NonNullable<AdminAccountsQuery["status"]>>("");
  const [totp, setTotp] = useState<"" | NonNullable<AdminAccountsQuery["totp"]>>("");
  const [selected, setSelected] = useState<UserProfile | "new" | null>(null);

  useEffect(() => {
    setQDraft(initialQuery);
    setQ(initialQuery);
    setPage(1);
  }, [initialQuery]);

  useEffect(() => {
    if (qDraft === q) return;
    const timer = window.setTimeout(() => {
      setQ(qDraft);
      setPage(1);
    }, 240);
    return () => window.clearTimeout(timer);
  }, [qDraft, q]);

  const api = adminApi[group];
  const list = useAdminResource(
    () =>
      api.list({
        page,
        q: q.trim() || undefined,
        tier: group === "customers" && tier ? tier : undefined,
        status: status || undefined,
        totp: group === "staff" && totp ? totp : undefined,
      }),
    `${group}:${page}:${q.trim()}:${tier}:${status}:${totp}`,
    true,
    { keepPreviousData: true },
  );
  const hasFilters = Boolean(q.trim() || tier || status || totp);

  return (
    <section className="erp-form">
      <div className="erp-heading">
        <h2 className="text-2xl">
          {group === "staff" ? copy("erp81") : copy("memberRewards")}
        </h2>
        <Button onClick={() => setSelected("new")}>{copy("erp82")}</Button>
      </div>
      {group === "customers" && <p>{copy("erp83")}</p>}

      <div className="erp-actions erp-filter-bar">
        <label className="erp-filter-search">
          {copy("erp29")}
          <input
            type="search"
            className="ww-input"
            placeholder={copy("erpAccountsSearchPlaceholder")}
            maxLength={255}
            value={qDraft}
            onChange={(e) => setQDraft(e.target.value)}
          />
        </label>
        {group === "customers" && (
          <label>
            {copy("erp85")}
            <select
              className="ww-input"
              value={tier}
              onChange={(e) => {
                setTier(e.target.value as "" | "STANDARD" | "VIP");
                setPage(1);
              }}
            >
              <option value="">{copy("erpAccountsAllTiers")}</option>
              <option value="STANDARD">{label("STANDARD")}</option>
              <option value="VIP">{label("VIP")}</option>
            </select>
          </label>
        )}
        <label>
          {copy("erp74")}
          <select
            className="ww-input"
            value={status}
            onChange={(e) => {
              setStatus(e.target.value as "" | NonNullable<AdminAccountsQuery["status"]>);
              setPage(1);
            }}
          >
            <option value="">{copy("erpAccountsAllStatuses")}</option>
            <option value="ACTIVE">{copy("erpAccountsStatusActive")}</option>
            <option value="SUSPENDED">{copy("erpAccountsStatusSuspended")}</option>
            <option value="PENDING_DELETION">{copy("erpAccountsStatusPendingDel")}</option>
          </select>
        </label>
        {group === "staff" && (
          <label>
            2FA
            <select
              className="ww-input"
              value={totp}
              onChange={(e) => {
                setTotp(e.target.value as "" | NonNullable<AdminAccountsQuery["totp"]>);
                setPage(1);
              }}
            >
              <option value="">{copy("erpAccountsAllTotp")}</option>
              <option value="ENABLED">{copy("erpTotpBadgeOn")}</option>
              <option value="DISABLED">{copy("erpAccountsTotpOff")}</option>
            </select>
          </label>
        )}
        {hasFilters && (
          <Button
            type="button"
            variant="secondary"
            onClick={() => {
              setQDraft("");
              setQ("");
              setTier("");
              setStatus("");
              setTotp("");
              setPage(1);
            }}
          >
            {copy("erpInvClearFilters")}
          </Button>
        )}
      </div>

      <ErpState error={list.error} retry={list.retry} />
      <div className="ww-soft-refresh" data-fetching={list.fetching ? "true" : undefined}>
        {list.fetching && <span className="ww-refresh-bar" aria-hidden="true" />}
        <div className="ww-soft-refresh-body">
          <BoneSkeleton
            name={`erp-accounts-${group}`}
            surface="erp"
            loading={list.loading}
            fixture={<ErpTableFixture cols={group === "customers" ? 5 : 4} rows={5} />}
          >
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
                            <small className="ww-muted" style={{ display: "block" }}>{u.email}</small>
                            {u.phone && (
                              <small className="ww-muted tabular-nums" style={{ display: "block" }}>
                                {u.phone}
                              </small>
                            )}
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
                              {group === "staff" && (
                                <StatusBadge tone={u.totpEnabled ? "celestial" : "gold"}>
                                  {u.totpEnabled ? copy("erpTotpBadgeOn") : copy("erpAccountsTotpOff")}
                                </StatusBadge>
                              )}
                            </div>
                          </td>
                          {group === "customers" && (
                            <td className="tabular-nums">
                              {u.availablePoints.toLocaleString(locale)} / {u.lifetimePoints.toLocaleString(locale)}
                            </td>
                          )}
                          <td>
                            <div className="erp-actions">
                              <Button variant="secondary" onClick={() => setSelected(u)}>
                                {copy("erp92")}
                              </Button>
                              {group === "customers" && (
                                <Link
                                  className="ww-button"
                                  data-variant="secondary"
                                  href={`/admin/don-hang?q=${encodeURIComponent(u.phone || u.email)}`}
                                >
                                  {copy("erpAccountsViewOrders")}
                                </Link>
                              )}
                            </div>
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
          </BoneSkeleton>
        </div>
      </div>
      {selected && (
        <AccountForm
          group={group}
          account={selected}
          close={() => setSelected(null)}
          saved={(message?: string) => {
            setSelected(null);
            list.retry();
            if (message) emitToast({ message, tone: "celestial" });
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
  saved: (message?: string) => void;
}) {
  const { t: copy, locale } = useLocale();
  const { user: actor } = useAccount();
  const u = account === "new" ? undefined : account;
  const form = useAuthForm();
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [pointsDelta, setPointsDelta] = useState("");
  const formRef = useRef<HTMLFormElement>(null);

  const parsedDelta = pointsDelta.trim() ? Number(pointsDelta) : null;
  const projectedPoints =
    u && parsedDelta !== null && Number.isInteger(parsedDelta)
      ? u.availablePoints + parsedDelta
      : null;

  const handleRestore = () => {
    if (!u || group !== "customers") return;
    const rawReason = formRef.current ? new FormData(formRef.current).get("reason") : "";
    void form.run(async () => {
      const reason = requireTrimmed(rawReason, "Vui lòng nhập lý do thao tác.", 1000);
      await adminApi.customers.restore(u.id, { reason });
      saved(copy("erpAccountsToastRestored"));
    });
  };
  const handleResetTotp = () => {
    if (!u || group !== "staff") return;
    const rawReason = formRef.current ? new FormData(formRef.current).get("reason") : "";
    void form.run(async () => {
      const reason = requireTrimmed(rawReason, "Vui lòng nhập lý do thao tác.", 1000);
      await adminApi.staff.resetTotp(u.id, { reason });
      saved(copy("erpAccountsToastTotpReset"));
    });
  };
  const handleDelete = () => {
    if (!u) return;
    const rawReason = formRef.current ? new FormData(formRef.current).get("reason") : "";
    void form.run(async () => {
      const reason = requireTrimmed(rawReason, "Vui lòng nhập lý do thao tác.", 1000);
      await adminApi[group].delete(u.id, { reason });
      saved(copy("erpAccountsToastSaved"));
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
              const email = requireTrimmed(d.get("email"), "Vui lòng nhập email.", 254).toLowerCase();
              if (!isValidEmail(email)) failValidation("Email không đúng định dạng.");
              const fullName = requireTrimmed(d.get("name"), "Vui lòng nhập họ và tên.", 255);
              const phone = optionalTrimmed(d.get("phone"));
              if (phone && !isValidPhone(phone)) failValidation("Số điện thoại VN phải gồm 10 số (03/05/07/08/09).");
              const password = String(d.get("password") ?? "");
              if (password && !validPassword(password)) failValidation(copy("passwordInvalid"));
              const rawPoints = pointsDelta.trim();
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
            saved(copy("erpAccountsToastSaved"));
          });
        }}
      >
        <ErpState error={form.error} />
        <Input label={copy("erp96")} name="name" defaultValue={u?.fullName} maxLength={255} required />
        <Input
          label={copy("email")}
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
            {copy("erp101")}
            <select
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
                {copy("erp104")}
              </span>
            </label>
            {group === "customers" && (
              <>
                <Input
                  label={copy("erp105")}
                  name="points"
                  type="number"
                  min={-u.availablePoints}
                  max={MAX_INT - u.availablePoints}
                  step={1}
                  value={pointsDelta}
                  onChange={(e) => setPointsDelta(e.target.value)}
                />
                {projectedPoints !== null && (
                  <p className="ww-notice tabular-nums">
                    {copy("erpAccountsPointsAfter")}:{" "}
                    <strong>
                      {u.availablePoints.toLocaleString(locale)} →{" "}
                      {projectedPoints.toLocaleString(locale)}
                    </strong>
                  </p>
                )}
              </>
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
          </>
        )}
        <Button type="submit" state={form.busy ? "loading" : "default"}>
          {copy("erp110")}
        </Button>
        {u && (
          <div className="erp-panel erp-danger-zone">
            <h4>{copy("erpAccountsDangerZone")}</h4>
            <p className="ww-muted">{copy("erpAccountsDangerHint")}</p>
            <div className="erp-actions">
              {!confirmDelete ? (
                <Button
                  type="button"
                  variant="secondary"
                  disabled={form.busy}
                  onClick={() => setConfirmDelete(true)}
                >
                  {copy("erp108")}
                </Button>
              ) : (
                <>
                  <Button
                    type="button"
                    state={form.busy ? "loading" : "default"}
                    onClick={handleDelete}
                  >
                    {copy("erp109")}
                  </Button>
                  <Button
                    type="button"
                    variant="secondary"
                    disabled={form.busy}
                    onClick={() => setConfirmDelete(false)}
                  >
                    {copy("close")}
                  </Button>
                </>
              )}
            </div>
          </div>
        )}
      </form>
    </Modal>
  );
}
