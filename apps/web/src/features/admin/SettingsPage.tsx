"use client";
import { useLocale } from "@/features/account/AppProviders";
import dynamic from "next/dynamic";
import { useState } from "react";
import { ExternalLink } from "lucide-react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { adminApi } from "@/lib/api/admin.api";
import { invalidateStoreConfig } from "@/features/catalog/useStoreConfig";
import { useAdminResource } from "./useAdmin";
import { useAuthForm } from "@/features/staff/useErp";
import { ErpHeading, ErpState, ErpTabs, Pager, StatusBadge } from "@/components/admin/ErpUi";
import { AuditLogTable } from "@/components/admin/AuditLogTable";
import { Button } from "@/components/ui/Button";
import { DatePickerInput } from "@/components/ui/DatePickerInput";
import { Input } from "@/components/ui/Input";
import { BoneSkeleton } from "@/components/ui/BoneSkeleton";
import { ErpTableFixture } from "@/components/ui/SkeletonFixtures";
import { MarkdownEditorField } from "./news/MarkdownToolbar";
import { emitToast } from "@/lib/toast";
import { HTTPS_URL_PATTERN, failValidation, isValidHttpsUrl, isValidIsoDate, isValidMonthDay, isValidSlug, optionalTrimmed, toSlug } from "@/lib/validation";
import type { PolicyPage, PolicyInput, StoreSetting } from "@/types/catalog.types";
import type { Locale } from "@/types/common.types";

const StorefrontMediaEditor = dynamic(
  () => import("./StorefrontMediaEditor").then((m) => m.StorefrontMediaEditor),
  { ssr: false, loading: () => <ErpState loading /> },
);
const NewsEditor = dynamic(
  () => import("./news/NewsEditor").then((m) => m.NewsEditor),
  { ssr: false, loading: () => <ErpState loading /> },
);

type SettingsTab = "store" | "media" | "news" | "policies" | "audit";
const SETTINGS_TABS: SettingsTab[] = ["store", "media", "news", "policies", "audit"];

export function SettingsPage() {
  const { t: copy } = useLocale();
  const params = useSearchParams();
  const router = useRouter();
  const path = usePathname();
  const tabParam = params.get("tab");
  const fromPost = params.get("fromPost");
  const activeTab: SettingsTab =
    tabParam && SETTINGS_TABS.includes(tabParam as SettingsTab)
      ? (tabParam as SettingsTab)
      : "store";
  const selectTab = (nextTab: SettingsTab, extra?: { fromPost?: string | null }) => {
    const next = new URLSearchParams(params.toString());
    if (nextTab === "store") next.delete("tab");
    else next.set("tab", nextTab);
    if (extra && "fromPost" in extra) {
      if (extra.fromPost) next.set("fromPost", extra.fromPost);
      else next.delete("fromPost");
    } else if (nextTab !== "media") {
      next.delete("fromPost");
    }
    const qs = next.toString();
    router.replace(qs ? `${path}?${qs}` : path, { scroll: false });
  };
  const settings = useAdminResource(
    adminApi.settings,
    "settings",
    activeTab === "store",
  );
  return (
    <>
      <ErpHeading title={copy("erp298")} />
      <ErpTabs
        label={copy("erpTabAria")}
        active={activeTab}
        onSelect={selectTab}
        tabs={[
          { key: "store", label: copy("erpSettingsTabStore") },
          { key: "media", label: copy("erpSettingsTabMedia") },
          { key: "news", label: copy("erpSettingsTabNews") },
          { key: "policies", label: copy("erpSettingsTabPolicies") },
          { key: "audit", label: copy("erpSettingsTabAudit") },
        ]}
      />
      {activeTab === "store" && (
        <>
          <ErpState {...settings} />
          {settings.data && (
            <StoreSettingsForm
              key={settings.data.data.updatedAt}
              initial={settings.data.data}
              onSaved={() => {
                invalidateStoreConfig();
                settings.retry();
              }}
            />
          )}
        </>
      )}
      {activeTab === "media" && (
        <StorefrontMediaEditor
          initialPostId={fromPost}
          onClearInitialPost={() => {
            if (fromPost) selectTab("media", { fromPost: null });
          }}
        />
      )}
      {activeTab === "news" && (
        <NewsEditor onPromoteToHero={(postId) => selectTab("media", { fromPost: postId })} />
      )}
      {activeTab === "policies" && <PoliciesEditor />}
      {activeTab === "audit" && <AuditLogTable />}
    </>
  );
}
function formatHolidayDisplay(isoDate: string): string {
  const parts = isoDate.split("-");
  if (parts.length !== 3) return isoDate;
  return `${parts[2]}/${parts[1]}/${parts[0]}`;
}

function StoreSettingsForm({
  initial,
  onSaved,
}: {
  initial: StoreSetting;
  onSaved: () => void;
}) {
  const { t: copy } = useLocale();
  const form = useAuthForm();
  const [isPaused, setIsPaused] = useState(Boolean(initial.isMaintenanceMode));
  const [confirmPause, setConfirmPause] = useState(Boolean(initial.isMaintenanceMode));
  const [holidayDates, setHolidayDates] = useState<string[]>(() =>
    [...(initial.holidayDates ?? [])].filter(isValidIsoDate).sort(),
  );
  const [holidayDraft, setHolidayDraft] = useState("");

  const addHoliday = () => {
    const trimmed = holidayDraft.trim();
    if (!trimmed || !isValidIsoDate(trimmed)) return;
    if (holidayDates.includes(trimmed) || holidayDates.length >= 366) {
      setHolidayDraft("");
      return;
    }
    setHolidayDates((prev) => [...prev, trimmed].sort());
    setHolidayDraft("");
  };

  const removeHoliday = (date: string) => {
    setHolidayDates((prev) => prev.filter((item) => item !== date));
  };

  return (
    <form
      className="erp-panel erp-settings-form"
      onSubmit={(e) => {
        e.preventDefault();
        const d = new FormData(e.currentTarget);
        void form.run(async () => {
          const reservationMinutes = Number(d.get("minutes"));
          if (!Number.isInteger(reservationMinutes) || reservationMinutes < 5 || reservationMinutes > 20) {
            failValidation("Thời gian giữ đơn chờ thanh toán phải là số nguyên từ 5 đến 20 phút.");
          }
          const finalHolidays =
            holidayDraft.trim() && isValidIsoDate(holidayDraft.trim()) && !holidayDates.includes(holidayDraft.trim())
              ? [...holidayDates, holidayDraft.trim()].sort()
              : holidayDates;
          if (finalHolidays.length > 366 || finalHolidays.some((item) => !isValidIsoDate(item))) {
            failValidation("Lịch ngày nghỉ chứa ngày không hợp lệ (tối đa 366 ngày).");
          }
          const maintenanceMessage = optionalTrimmed(d.get("message"));
          if (maintenanceMessage && maintenanceMessage.length > 2000) {
            failValidation("Nội dung thông báo tạm nghỉ tối đa 2000 ký tự.");
          }
          const messengerPageUrl = optionalTrimmed(d.get("messenger"));
          if (messengerPageUrl && !isValidHttpsUrl(messengerPageUrl)) {
            failValidation("Đường dẫn Messenger / Fanpage phải bắt đầu bằng https:// hợp lệ.");
          }
          const shopBirthdayMonth = Number(d.get("month"));
          const shopBirthdayDay = Number(d.get("day"));
          if (!isValidMonthDay(shopBirthdayMonth, shopBirthdayDay)) {
            failValidation("Ngày/tháng sinh nhật cửa hàng không tồn tại trên lịch.");
          }
          await adminApi.updateSettings({
            reservationMinutes,
            isMaintenanceMode: isPaused,
            maintenanceMessage,
            holidayDates: finalHolidays,
            messengerPageUrl,
            shopBirthdayMonth,
            shopBirthdayDay,
          });
          onSaved();
          form.setSuccess(copy("erp299"));
          emitToast({ message: copy("erp299"), tone: "celestial" });
        });
      }}
    >
      <header className="erp-settings-head">
        <div className="erp-settings-head-copy">
          <h2>{copy("erp300")}</h2>
          <p className="ww-muted">{copy("erpStoreIntro")}</p>
        </div>
        <span className="erp-settings-status" data-paused={isPaused ? "true" : "false"}>
          {isPaused ? copy("erpStoreStatusPaused") : copy("erpStoreStatusOpen")}
        </span>
      </header>

      <section className="erp-settings-section">
        <div className="erp-settings-section-head">
          <h3>{copy("erpStoreSecPayment")}</h3>
          <p className="ww-muted">{copy("erpStoreSecPaymentDesc")}</p>
        </div>
        <div className="erp-settings-single-col">
          <Input
            label={copy("erp301")}
            name="minutes"
            type="number"
            min={5}
            max={20}
            step={1}
            defaultValue={initial.reservationMinutes}
            hint={copy("erpStoreHoldHint")}
            required
          />
        </div>
      </section>

      <section className="erp-settings-section">
        <div className="erp-settings-section-head">
          <h3>{copy("erpStoreSecOperation")}</h3>
          <p className="ww-muted">{copy("erpStoreSecOperationDesc")}</p>
        </div>

        <label className="erp-settings-toggle" data-active={isPaused ? "true" : "false"}>
          <input
            type="checkbox"
            name="maintenance"
            checked={isPaused}
            onChange={(e) => {
              const next = e.target.checked;
              setIsPaused(next);
              if (!next) setConfirmPause(false);
              else if (initial.isMaintenanceMode) setConfirmPause(true);
            }}
          />
          <span className="erp-settings-toggle-copy">
            <strong>{copy("erp302")}</strong>
            <small className="ww-muted">{copy("erpStorePauseHint")}</small>
          </span>
        </label>
        {isPaused && !initial.isMaintenanceMode && (
          <label className="erp-panel erp-danger-zone ww-check">
            <input
              type="checkbox"
              checked={confirmPause}
              onChange={(e) => setConfirmPause(e.target.checked)}
              required
            />
            <span>{copy("erpStoreMaintenanceConfirm")}</span>
          </label>
        )}

        <div className="ww-field">
          <label htmlFor="erp-store-pause-msg">{copy("erp303")}</label>
          <textarea
            id="erp-store-pause-msg"
            name="message"
            className="ww-input erp-settings-textarea"
            rows={2}
            maxLength={2000}
            placeholder={copy("erpStoreMessagePlaceholder")}
            defaultValue={initial.maintenanceMessage ?? ""}
          />
          <small className="ww-muted">{copy("erpStoreMessageHint")}</small>
        </div>

        <div className="ww-field">
          <label htmlFor="erp-store-holiday-picker">{copy("erp304")}</label>
          <div className="erp-settings-holiday-bar">
            <DatePickerInput
              id="erp-store-holiday-picker"
              mode="date"
              value={holidayDraft}
              onValueChange={setHolidayDraft}
            />
            <Button
              type="button"
              variant="secondary"
              disabled={!holidayDraft || !isValidIsoDate(holidayDraft)}
              onClick={addHoliday}
            >
              {copy("erpStoreHolidayAdd")}
            </Button>
          </div>
          {holidayDates.length > 0 ? (
            <div className="erp-cta-chips erp-settings-holiday-chips">
              {holidayDates.map((date) => (
                <button
                  key={date}
                  type="button"
                  className="erp-cta-chip tabular-nums"
                  aria-label={`${copy("erpStoreHolidayRemove")} ${formatHolidayDisplay(date)}`}
                  onClick={() => removeHoliday(date)}
                >
                  <span>{formatHolidayDisplay(date)}</span>
                  <span aria-hidden="true">×</span>
                </button>
              ))}
            </div>
          ) : (
            <p className="erp-settings-holiday-empty ww-muted">{copy("erpStoreHolidayEmpty")}</p>
          )}
          <small className="ww-muted">{copy("erpStoreHolidayHint")}</small>
        </div>
      </section>

      <section className="erp-settings-section">
        <div className="erp-settings-section-head">
          <h3>{copy("erpStoreSecContact")}</h3>
          <p className="ww-muted">{copy("erpStoreSecContactDesc")}</p>
        </div>

        <Input
          label={copy("messengerLink")}
          name="messenger"
          type="url"
          pattern={HTTPS_URL_PATTERN}
          maxLength={2000}
          placeholder={copy("erpStoreMessengerPlaceholder")}
          hint={copy("erpStoreMessengerHint")}
          defaultValue={initial.messengerPageUrl ?? ""}
        />

        <div className="erp-settings-birthday">
          <div className="erp-grid">
            <Input
              label={copy("erp306")}
              name="day"
              type="number"
              min={1}
              max={31}
              step={1}
              defaultValue={initial.shopBirthdayDay}
              required
            />
            <Input
              label={copy("erp305")}
              name="month"
              type="number"
              min={1}
              max={12}
              step={1}
              defaultValue={initial.shopBirthdayMonth}
              required
            />
          </div>
          <small className="ww-muted">{copy("erpStoreBirthdayHint")}</small>
        </div>
      </section>

      <footer className="erp-settings-footer">
        <div className="erp-settings-feedback">
          <ErpState error={form.error} />
          {form.success && (
            <p role="status" className="ww-success">
              {form.success}
            </p>
          )}
        </div>
        <Button
          type="submit"
          state={form.busy ? "loading" : "default"}
          disabled={isPaused && !initial.isMaintenanceMode && !confirmPause}
        >
          {copy("erp307")}
        </Button>
      </footer>
    </form>
  );
}

function PoliciesEditor() {
  const { t: copy } = useLocale();
  const [page, setPage] = useState(1);
  const policies = useAdminResource(
    () => adminApi.list("policies", { page }),
    `policies:${page}`,
  );
  const [selected, setSelected] = useState<PolicyPage | "new" | null>(null);
  return (
    <section className="erp-form">
      <div className="erp-heading">
        <div>
          <h2 className="text-2xl">{copy("erp308")}</h2>
          <p className="ww-muted">{copy("erp310")}</p>
        </div>
        <Button variant="secondary" onClick={() => setSelected("new")}>
          {copy("erp309")}
        </Button>
      </div>
      <ErpState error={policies.error} retry={policies.retry} />
      <BoneSkeleton
        name="erp-policies-table"
        surface="erp"
        loading={policies.loading}
        fixture={<ErpTableFixture cols={4} rows={5} />}
      >
        {policies.data && (
          <>
            <div className="erp-table-wrap">
              <table className="erp-table">
                <thead>
                  <tr>
                    <th>{copy("erpPolicyTableTitle")}</th>
                    <th>{copy("erpPolicyTableSlug")}</th>
                    <th>{copy("erpPolicyTableLocales")}</th>
                    <th>{copy("erp75")}</th>
                  </tr>
                </thead>
                <tbody>
                  {policies.data.data.map((p) => {
                    const viTr = p.translations.find((tr) => tr.locale === "vi");
                    const enTr = p.translations.find((tr) => tr.locale === "en");
                    return (
                      <tr key={p.id}>
                        <td><strong>{viTr?.title ?? p.slug}</strong></td>
                        <td className="ww-muted tabular-nums">/chinh-sach/{p.slug}</td>
                        <td>
                          <div className="erp-actions">
                            <StatusBadge tone={viTr ? "celestial" : "neutral"}>VI</StatusBadge>
                            <StatusBadge tone={enTr ? "celestial" : "neutral"}>EN</StatusBadge>
                          </div>
                        </td>
                        <td>
                          <div className="erp-actions">
                            <Button variant="secondary" onClick={() => setSelected(p)}>
                              {copy("erp187")}
                            </Button>
                            <a
                              className="ww-button erp-icon-link"
                              data-variant="secondary"
                              href={`/chinh-sach/${p.slug}`}
                              target="_blank"
                              rel="noreferrer"
                              title={copy("erpPolicyViewLive")}
                              aria-label={`${copy("erpPolicyViewLive")}: ${viTr?.title ?? p.slug}`}
                            >
                              <ExternalLink size={13} aria-hidden="true" />
                            </a>
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
            <Pager
              page={page}
              onPage={setPage}
              total={policies.data.meta?.total ?? 0}
            />
          </>
        )}
      </BoneSkeleton>
      {selected && (
        <PolicyForm
          key={selected === "new" ? "new" : selected.id}
          policy={selected}
          close={() => setSelected(null)}
          saved={() => {
            setSelected(null);
            policies.retry();
          }}
        />
      )}
    </section>
  );
}
function PolicyForm({
  policy,
  close,
  saved,
}: {
  policy: PolicyPage | "new";
  close: () => void;
  saved: () => void;
}) {
  const { t: copy, label } = useLocale();
  const p = policy === "new" ? undefined : policy;
  const form = useAuthForm();
  const [translations, setTranslations] = useState<PolicyInput["translations"]>(
    p?.translations
      .filter((tr) => tr.locale === "vi" || tr.locale === "en")
      .map(({ locale, title, bodyMarkdown }) => ({
        locale,
        title,
        bodyMarkdown,
      })) ?? [{ locale: "vi", title: "", bodyMarkdown: "" }],
  );
  const [locale, setLocale] = useState<Locale>("vi");
  const current = translations.find((t) => t.locale === locale);
  const update = (key: "title" | "bodyMarkdown", value: string) =>
    setTranslations((rows) =>
      rows.some((r) => r.locale === locale)
        ? rows.map((r) => (r.locale === locale ? { ...r, [key]: value } : r))
        : [...rows, { locale, title: "", bodyMarkdown: "", [key]: value }],
    );
  const hasLoc = (loc: Locale) =>
    translations.some((t) => t.locale === loc && (t.title.trim() || t.bodyMarkdown.trim()));
  return (
    <form
      className="erp-panel erp-form"
      onSubmit={(e) => {
        e.preventDefault();
        void form.run(async () => {
          const filled = translations
            .filter((t) => t.title.trim() || t.bodyMarkdown.trim())
            .map((t) => ({ locale: t.locale, title: t.title.trim(), bodyMarkdown: t.bodyMarkdown.trim() }));
          if (!filled.length) failValidation("Vui lòng nhập ít nhất một bản dịch chính sách.");
          if (filled.some((t) => !t.title || !t.bodyMarkdown)) {
            failValidation("Mỗi ngôn ngữ đã nhập cần đủ cả tiêu đề và nội dung.");
          }
          if (!p && !filled.some((t) => t.locale === "vi")) {
            failValidation("Trang chính sách mới bắt buộc có bản tiếng Việt.");
          }
          const viTitle = filled.find((t) => t.locale === "vi")?.title ?? "";
          const enTitle = filled.find((t) => t.locale === "en")?.title ?? "";
          const slug = p?.slug ?? (toSlug(viTitle) || toSlug(enTitle));
          if (!isValidSlug(slug)) failValidation("Tiêu đề chính sách cần có chữ cái hoặc số hợp lệ.");
          await adminApi.savePolicy(slug, { translations: filled });
          emitToast({ message: copy("erpToastSaved"), tone: "celestial" });
          saved();
        });
      }}
    >
      <div className="erp-heading">
        <h3>{p ? `/chinh-sach/${p.slug}` : copy("erp309")}</h3>
        <ErpTabs
          label={copy("erp190")}
          active={locale}
          onSelect={setLocale}
          tabs={(["vi", "en"] as const).map((loc) => ({
            key: loc,
            label: label(loc),
            dotTone: hasLoc(loc) ? "celestial" : "neutral",
          }))}
        />
      </div>
      <Input
        label={copy("erp312")}
        value={current?.title ?? ""}
        onChange={(e) => update("title", e.target.value)}
        maxLength={255}
      />
      <MarkdownEditorField
        label={copy("erp193")}
        value={current?.bodyMarkdown ?? ""}
        onChange={(next) => update("bodyMarkdown", next)}
        disabled={form.busy}
        onError={(msg) => {
          void form.run(async () => {
            failValidation(msg);
          });
        }}
      />
      <p className="ww-muted">{copy("erp313")}</p>
      <ErpState error={form.error} />
      <div className="erp-actions">
        <Button type="submit" state={form.busy ? "loading" : "default"}>
          {copy("erp314")}
        </Button>
        <Button type="button" variant="secondary" disabled={form.busy} onClick={close}>
          {copy("erp315")}
        </Button>
      </div>
    </form>
  );
}
