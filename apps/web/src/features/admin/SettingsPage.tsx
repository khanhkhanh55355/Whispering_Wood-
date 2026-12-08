"use client";
import { useState } from "react";
import { adminApi } from "@/lib/api/admin.api";
import { useAdminResource } from "./useAdmin";
import { useAuthForm } from "@/features/staff/useErp";
import { ErpHeading, ErpState, Pager } from "@/components/admin/ErpUi";
import { AuditLogTable } from "@/components/admin/AuditLogTable";
import { AccountsEditor } from "./AccountsEditor";
import { Button } from "@/components/ui/Button";
import { Input } from "@/components/ui/Input";
import type { PolicyPage, PolicyInput } from "@/types/catalog.types";
import type { Locale } from "@/types/common.types";
export function SettingsPage() {
  const settings = useAdminResource(adminApi.settings, "settings");
  const form = useAuthForm();
  return (
    <>
      <ErpHeading title="Cài đặt, Nhân sự & Chính sách" />
      <ErpState {...settings} />
      {settings.data && (
        <form
          key={settings.data.data.updatedAt}
          className="erp-panel erp-form"
          onSubmit={(e) => {
            e.preventDefault();
            const d = new FormData(e.currentTarget);
            void form.run(async () => {
              await adminApi.updateSettings({
                reservationMinutes: Number(d.get("minutes")),
                isMaintenanceMode: d.has("maintenance"),
                maintenanceMessage: String(d.get("message")) || null,
                holidayDates: String(d.get("holidays"))
                  .split(/[\s,]+/)
                  .filter(Boolean),
                messengerPageUrl: String(d.get("messenger")) || null,
                b2bHotline: String(d.get("hotline")) || null,
                shopBirthdayMonth: Number(d.get("month")),
                shopBirthdayDay: Number(d.get("day")),
              });
              settings.retry();
              form.setSuccess("Đã lưu cấu hình.");
            });
          }}
        >
          <h2>Cấu hình cửa hàng</h2>
          <Input
            label="Giữ chỗ tồn kho (5–20 phút)"
            name="minutes"
            type="number"
            min={5}
            max={20}
            step={1}
            defaultValue={settings.data.data.reservationMinutes}
            required
          />
          <label>
            <span>
              <input
                type="checkbox"
                name="maintenance"
                defaultChecked={settings.data.data.isMaintenanceMode}
              />{" "}
              Holiday Mode · tạm ngừng nhận đơn
            </span>
          </label>
          <Input
            label="Thông báo tạm nghỉ"
            name="message"
            defaultValue={settings.data.data.maintenanceMessage ?? ""}
          />
          <Input
            label="Ngày nghỉ (YYYY-MM-DD, phân cách dấu phẩy)"
            name="holidays"
            defaultValue={settings.data.data.holidayDates?.join(", ") ?? ""}
          />
          <Input
            label="Messenger URL"
            name="messenger"
            type="url"
            defaultValue={settings.data.data.messengerPageUrl ?? ""}
          />
          <Input
            label="Hotline B2B"
            name="hotline"
            defaultValue={settings.data.data.b2bHotline ?? ""}
          />
          <div className="erp-grid">
            <Input
              label="Tháng sinh nhật Shop"
              name="month"
              type="number"
              min={1}
              max={12}
              step={1}
              defaultValue={settings.data.data.shopBirthdayMonth}
              required
            />
            <Input
              label="Ngày sinh nhật Shop"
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
            Lưu cấu hình
          </Button>
        </form>
      )}
      <AccountsEditor group="staff" />
      <PoliciesEditor />
      <AuditLogTable />
    </>
  );
}
function PoliciesEditor() {
  const [page, setPage] = useState(1);
  const policies = useAdminResource(
    () => adminApi.list("policies", { page }),
    `policies:${page}`,
  );
  const [selected, setSelected] = useState<PolicyPage | "new" | null>(null);
  return (
    <section className="erp-form">
      <div className="erp-heading">
        <h2 className="text-2xl">Policy Editor · vi / en / zh / ko</h2>
        <Button variant="secondary" onClick={() => setSelected("new")}>
          Thêm trang chính sách
        </Button>
      </div>
      <p>
        OQ-001: chủ shop điền nội dung điều kiện hủy / đổi trả. Không có chính
        sách tự sinh.
      </p>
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
        const d = new FormData(e.currentTarget);
        void form.run(async () => {
          await adminApi.savePolicy(p?.slug ?? String(d.get("slug")), {
            translations: translations.filter(
              (t) => t.title.trim() || t.bodyMarkdown.trim(),
            ),
          });
          saved();
        });
      }}
    >
      <Input
        label="Slug chính sách"
        name="slug"
        defaultValue={p?.slug}
        readOnly={!!p}
        required
      />
      <label>
        Ngôn ngữ
        <select
          className="ww-input"
          value={locale}
          onChange={(e) => setLocale(e.target.value as Locale)}
        >
          {["vi", "en", "zh", "ko"].map((x) => (
            <option key={x}>{x}</option>
          ))}
        </select>
      </label>
      <Input
        label="Tiêu đề"
        value={current?.title ?? ""}
        onChange={(e) => update("title", e.target.value)}
      />
      <label>
        Nội dung Markdown
        <textarea
          className="ww-input"
          value={current?.bodyMarkdown ?? ""}
          onChange={(e) => update("bodyMarkdown", e.target.value)}
        />
      </label>
      <p>
        Lưu gửi đầy đủ các bản dịch đã nhập; để trống cả tiêu đề và nội dung để
        bỏ bản dịch đó.
      </p>
      <ErpState error={form.error} />
      <div className="erp-actions">
        <Button type="submit" state={form.busy ? "loading" : "default"}>
          Lưu chính sách
        </Button>
        <Button variant="secondary" disabled={form.busy} onClick={close}>
          Đóng
        </Button>
      </div>
    </form>
  );
}
