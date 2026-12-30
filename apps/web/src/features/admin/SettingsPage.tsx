"use client";
import { useLocale } from "@/features/account/AppProviders";
import dynamic from "next/dynamic";
import { useState } from "react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { adminApi } from "@/lib/api/admin.api";
import { invalidateStoreConfig } from "@/features/catalog/useStoreConfig";
import { useAdminResource } from "./useAdmin";
import { useAuthForm } from "@/features/staff/useErp";
import { ErpHeading, ErpState, ErpTabs, Pager } from "@/components/admin/ErpUi";
import { AuditLogTable } from "@/components/admin/AuditLogTable";
import { Button } from "@/components/ui/Button";
import { Input } from "@/components/ui/Input";
import { emitToast } from "@/lib/toast";
import { HTTPS_URL_PATTERN, failValidation, isValidHttpsUrl, isValidIsoDate, isValidMonthDay, isValidSlug, optionalTrimmed, toSlug } from "@/lib/validation";
import type { PolicyPage, PolicyInput } from "@/types/catalog.types";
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
  const form = useAuthForm();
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
            <form
              key={settings.data.data.updatedAt}
              className="erp-panel erp-form"
              onSubmit={(e) => {
                e.preventDefault();
                const d = new FormData(e.currentTarget);
                void form.run(async () => {
                  const reservationMinutes = Number(d.get("minutes"));
                  if (!Number.isInteger(reservationMinutes) || reservationMinutes < 5 || reservationMinutes > 20) {
                    failValidation("Thời gian giữ chỗ phải là số nguyên từ 5 đến 20 phút.");
                  }
                  const holidayDates = String(d.get("holidays") ?? "")
                    .split(/[\s,]+/)
                    .filter(Boolean);
                  if (holidayDates.length > 366 || holidayDates.some((item) => !isValidIsoDate(item))) {
                    failValidation("Ngày nghỉ lễ phải đúng định dạng YYYY-MM-DD (tối đa 366 ngày).");
                  }
                  if (new Set(holidayDates).size !== holidayDates.length) {
                    failValidation("Danh sách ngày nghỉ lễ có ngày bị trùng.");
                  }
                  const maintenanceMessage = optionalTrimmed(d.get("message"));
                  if (maintenanceMessage && maintenanceMessage.length > 2000) failValidation("Thông báo tạm nghỉ tối đa 2000 ký tự.");
                  const messengerPageUrl = optionalTrimmed(d.get("messenger"));
                  if (messengerPageUrl && !isValidHttpsUrl(messengerPageUrl)) failValidation("Liên kết Messenger phải dùng HTTPS hợp lệ.");
                  const shopBirthdayMonth = Number(d.get("month"));
                  const shopBirthdayDay = Number(d.get("day"));
                  if (!isValidMonthDay(shopBirthdayMonth, shopBirthdayDay)) {
                    failValidation("Ngày/tháng sinh nhật Shop không tồn tại trên lịch.");
                  }
                  await adminApi.updateSettings({
                    reservationMinutes,
                    isMaintenanceMode: d.has("maintenance"),
                    maintenanceMessage,
                    holidayDates,
                    messengerPageUrl,
                    shopBirthdayMonth,
                    shopBirthdayDay,
                  });
                  invalidateStoreConfig();
                  settings.retry();
                  form.setSuccess(copy("erp299"));
                  emitToast({ message: copy("erp299"), tone: "celestial" });
                });
              }}
            >
              <h2>{copy("erp300")}</h2>
              <div className="erp-grid">
                <Input
                  label={copy("erp301")}
                  name="minutes"
                  type="number"
                  min={5}
                  max={20}
                  step={1}
                  defaultValue={settings.data.data.reservationMinutes}
                  required
                />
                <Input
                  label={copy("erp304")}
                  name="holidays"
                  placeholder="YYYY-MM-DD, YYYY-MM-DD"
                  defaultValue={settings.data.data.holidayDates?.join(", ") ?? ""}
                />
              </div>
              <label>
                <span>
                  <input
                    type="checkbox"
                    name="maintenance"
                    defaultChecked={settings.data.data.isMaintenanceMode}
                  />{" "}
                  {copy("erp302")}
                </span>
              </label>
              <Input
                label={copy("erp303")}
                name="message"
                maxLength={2000}
                defaultValue={settings.data.data.maintenanceMessage ?? ""}
              />
              <Input
                label={copy("messengerLink")}
                name="messenger"
                type="url"
                pattern={HTTPS_URL_PATTERN}
                maxLength={2000}
                defaultValue={settings.data.data.messengerPageUrl ?? ""}
              />
              <div className="erp-grid">
                <Input
                  label={copy("erp305")}
                  name="month"
                  type="number"
                  min={1}
                  max={12}
                  step={1}
                  defaultValue={settings.data.data.shopBirthdayMonth}
                  required
                />
                <Input
                  label={copy("erp306")}
                  name="day"
                  type="number"
                  min={1}
                  max={31}
                  step={1}
                  defaultValue={settings.data.data.shopBirthdayDay}
                  required
                />
              </div>
              <ErpState error={form.error} />
              {form.success && <p role="status">{form.success}</p>}
              <Button type="submit" state={form.busy ? "loading" : "default"}>
                {copy("erp307")}
              </Button>
            </form>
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
        <h2 className="text-2xl">{copy("erp308")}</h2>
        <Button variant="secondary" onClick={() => setSelected("new")}>
          {copy("erp309")}</Button>
      </div>
      <p>
        {copy("erp310")}</p>
      <ErpState {...policies} />
      <div className="erp-actions">
        {policies.data?.data.map((p) => (
          <Button variant="secondary" key={p.id} onClick={() => setSelected(p)}>
            {p.slug}
          </Button>
        ))}
      </div>
      {policies.data && (
        <Pager
          page={page}
          onPage={setPage}
          total={policies.data.meta?.total ?? 0}
        />
      )}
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
    p?.translations.map(({ locale, title, bodyMarkdown }) => ({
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
      <label>
        {copy("erp190")}<select
          className="ww-input"
          value={locale}
          onChange={(e) => setLocale(e.target.value as Locale)}
        >
          {["vi", "en", "zh", "ko"].map((x) => (
            <option key={x} value={x}>{label(x)}</option>
          ))}
        </select>
      </label>
      <Input
        label={copy("erp312")}
        value={current?.title ?? ""}
        onChange={(e) => update("title", e.target.value)}
        maxLength={255}
      />
      <label>
        {copy("erp193")}<textarea
          className="ww-input"
          value={current?.bodyMarkdown ?? ""}
          onChange={(e) => update("bodyMarkdown", e.target.value)}
          maxLength={200000}
        />
      </label>
      <p>
        {copy("erp313")}</p>
      <ErpState error={form.error} />
      <div className="erp-actions">
        <Button type="submit" state={form.busy ? "loading" : "default"}>
          {copy("erp314")}</Button>
        <Button variant="secondary" disabled={form.busy} onClick={close}>
          {copy("erp315")}</Button>
      </div>
    </form>
  );
}
