"use client";
import { useLocale } from "@/features/account/AppProviders";
import { useState } from "react";
import { adminApi } from "@/lib/api/admin.api";
import { useAdminResource } from "./useAdmin";
import { useAuthForm } from "@/features/staff/useErp";
import { ErpHeading, ErpState, Pager } from "@/components/admin/ErpUi";
import { Button } from "@/components/ui/Button";
import { Input } from "@/components/ui/Input";
import { Modal } from "@/components/ui/Modal";
import type {
  Voucher,
  VoucherInput,
  BirthdayOffer,
  StoreSetting,
} from "@/types/catalog.types";
import { AccountsEditor } from "./AccountsEditor";
export function PromotionsPage() {
  const { t: copy, locale } = useLocale();
  const [page, setPage] = useState(1);
  const list = useAdminResource(
    () => adminApi.list("vouchers", { page }),
    `vouchers:${page}`,
  );
  const settings = useAdminResource(adminApi.settings, "offers");
  const [selected, setSelected] = useState<Voucher | "new" | null>(null);
  return (
    <>
      <ErpHeading title={copy("erp231")}>
        <Button onClick={() => setSelected("new")}>{copy("erp232")}</Button>
      </ErpHeading>
      <p className="erp-panel">
        {copy("erp233")}</p>
      <ErpState {...list} />
      {list.data && (
        <>
          <div className="erp-table-wrap">
            <table className="erp-table">
              <thead>
                <tr>
                  <th>{copy("erp234")}</th>
                  <th>{copy("erp235")}</th>
                  <th>{copy("erp236")}</th>
                  <th>{copy("erp237")}</th>
                  <th>{copy("erp1")}</th>
                  <th>{copy("erp75")}</th>
                </tr>
              </thead>
              <tbody>
                {list.data.data.map((v) => (
                  <tr key={v.id}>
                    <td>
                      {v.code}
                      <br />
                      {v.isActive ? copy("erp238") : copy("erp239")}
                    </td>
                    <td>
                      {v.discountValue}
                      {v.discountType === "PERCENT" ? "%" : "đ"}
                      <br />
                      {copy("erp240")}{" "}{v.maxDiscount ?? "—"}
                    </td>
                    <td>{v.minOrderValue.toLocaleString(locale)}đ</td>
                    <td>
                      {v.usedCount}/{v.usageLimit ?? copy("erp241")}
                    </td>
                    <td>
                      {new Date(v.startAt).toLocaleString(locale)} →{" "}
                      {new Date(v.endAt).toLocaleString(locale)}
                    </td>
                    <td>
                      <Button
                        variant="secondary"
                        onClick={() => setSelected(v)}
                      >
                        {copy("erp242")}</Button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
            {!list.data.data.length && (
              <p className="erp-panel">{copy("erp243")}</p>
            )}
          </div>
          <Pager
            page={page}
            onPage={setPage}
            total={list.data.meta?.total ?? 0}
          />
        </>
      )}
      <ErpState {...settings} />
      {settings.data && (
        <OfferSettings
          key={settings.data.data.updatedAt}
          settings={settings.data.data}
          saved={settings.retry}
        />
      )}
      <AccountsEditor group="customers" />
      {selected && (
        <VoucherForm
          voucher={selected}
          close={() => setSelected(null)}
          saved={() => {
            setSelected(null);
            list.retry();
          }}
        />
      )}
    </>
  );
}
function VoucherForm({
  voucher,
  close,
  saved,
}: {
  voucher: Voucher | "new";
  close: () => void;
  saved: () => void;
}) {
  const { t: copy, label } = useLocale();
  const v = voucher === "new" ? undefined : voucher;
  const form = useAuthForm();
  const [remove, setRemove] = useState(false);
  const local = (s?: string) =>
    s
      ? new Date(
          new Date(s).getTime() - new Date(s).getTimezoneOffset() * 60000,
        )
          .toISOString()
          .slice(0, 16)
      : "";
  return (
    <Modal
      open
      title={v ? copy("erp242") : copy("erp244")}
      onClose={() => {
        if (!form.busy) close();
      }}
    >
      <form
        className="erp-form"
        onSubmit={(e) => {
          e.preventDefault();
          const d = new FormData(e.currentTarget);
          const body: VoucherInput = {
            code: String(d.get("code")),
            discountType: d.get("type") as "PERCENT" | "FIXED",
            discountValue: Number(d.get("value")),
            maxDiscount: d.get("max") ? Number(d.get("max")) : null,
            minOrderValue: Number(d.get("min")),
            scope: d.get("scope") as VoucherInput["scope"],
            scopeTargetIds: String(d.get("targets"))
              .split(/[\s,]+/)
              .filter(Boolean),
            usageLimit: d.get("usage") ? Number(d.get("usage")) : null,
            perUserLimit: Number(d.get("perUser")),
            startAt: new Date(String(d.get("start"))).toISOString(),
            endAt: new Date(String(d.get("end"))).toISOString(),
            isActive: d.has("active"),
            excludeSaleItems: true,
          };
          void form.run(async () => {
            if (v) await adminApi.updateVoucher(v.id, body);
            else await adminApi.createVoucher(body);
            saved();
          });
        }}
      >
        <ErpState error={form.error} />
        <Input label={copy("erp245")} name="code" defaultValue={v?.code} required />
        <DiscountFields offer={v} />
        <Input
          label={copy("erp246")}
          name="min"
          type="number"
          min={0}
          step={1}
          defaultValue={v?.minOrderValue ?? 0}
          required
        />
        <label>
          {copy("erp247")}<select
            className="ww-input"
            name="scope"
            defaultValue={v?.scope ?? "ALL"}
          >
            {["ALL", "CATEGORY", "PRODUCT"].map((x) => (
              <option key={x} value={x}>{label(x)}</option>
            ))}
          </select>
        </label>
        <Input
          label={copy("erp248")}
          name="targets"
          defaultValue={v?.scopeTargetIds?.join(",") ?? ""}
        />
        <Input
          label={copy("erp249")}
          name="usage"
          type="number"
          min={1}
          step={1}
          defaultValue={v?.usageLimit ?? ""}
        />
        <Input
          label={copy("erp250")}
          name="perUser"
          type="number"
          min={1}
          step={1}
          defaultValue={v?.perUserLimit ?? 1}
          required
        />
        <Input
          label={copy("erp251")}
          name="start"
          type="datetime-local"
          defaultValue={local(v?.startAt)}
          required
        />
        <Input
          label={copy("erp252")}
          name="end"
          type="datetime-local"
          defaultValue={local(v?.endAt)}
          required
        />
        <label>
          <span>
            <input
              type="checkbox"
              name="active"
              defaultChecked={v?.isActive ?? false}
            />{" "}
            {copy("erp253")}</span>
        </label>
        <Button type="submit" state={form.busy ? "loading" : "default"}>
          {copy("erp254")}</Button>
        {v && (
          <>
            <Button variant="secondary" onClick={() => setRemove(true)}>
              {copy("erp255")}</Button>
            {remove && (
              <Button
                disabled={form.busy}
                onClick={() => {
                  void form.run(async () => {
                    await adminApi.deleteVoucher(v.id);
                    saved();
                  });
                }}
              >
                {copy("erp202")}</Button>
            )}
          </>
        )}
      </form>
    </Modal>
  );
}
function DiscountFields({
  offer,
}: {
  offer?: {
    discountType: string;
    discountValue: number;
    maxDiscount?: number | null;
  };
}) {
  const { t: copy } = useLocale();
  return (
    <>
      <label>
        {copy("erp256")}<select
          className="ww-input"
          name="type"
          defaultValue={offer?.discountType ?? "PERCENT"}
        >
          <option value="PERCENT">{copy("erp257")}</option>
          <option value="FIXED">{copy("erp258")}</option>
        </select>
      </label>
      <Input
        label={copy("erp259")}
        name="value"
        type="number"
        min={1}
        step={1}
        defaultValue={offer?.discountValue}
        required
      />
      <Input
        label={copy("erp260")}
        name="max"
        type="number"
        min={1}
        step={1}
        defaultValue={offer?.maxDiscount ?? ""}
      />
    </>
  );
}
function OfferSettings({
  settings,
  saved,
}: {
  settings: StoreSetting;
  saved: () => void;
}) {
  const { t: copy } = useLocale();
  const form = useAuthForm();
  return (
    <section className="erp-form">
      <h2 className="text-2xl">{copy("erp261")}</h2>
      <ErpState error={form.error} />
      <form
        className="erp-panel erp-form"
        onSubmit={(e) => {
          e.preventDefault();
          const d = new FormData(e.currentTarget);
          void form.run(async () => {
            await adminApi.updateSettings({
              maxOrderDiscountPercent:
                d.get("cap") !== "" ? Number(d.get("cap")) : null,
            });
            saved();
          });
        }}
      >
        <Input
          label={copy("erp262")}
          name="cap"
          type="number"
          min={0}
          max={99}
          step={1}
          defaultValue={settings.maxOrderDiscountPercent ?? ""}
        />
        <Button type="submit" disabled={form.busy}>
          {copy("erp263")}</Button>
      </form>
      <div className="erp-grid">
        {(["birthdayUserOffer", "birthdayShopOffer"] as const).map(
          (key, index) => (
            <BirthdayForm
              key={key}
              name={index ? copy("erp264") : copy("erp265")}
              offer={settings[key]}
              saved={async (offer) => {
                await adminApi.updateSettings({ [key]: offer });
                saved();
              }}
            />
          ),
        )}
      </div>
    </section>
  );
}
function BirthdayForm({
  name,
  offer,
  saved,
}: {
  name: string;
  offer: BirthdayOffer | null;
  saved: (offer: BirthdayOffer | null) => Promise<void>;
}) {
  const { t: copy } = useLocale();
  const form = useAuthForm();
  const [enabled, setEnabled] = useState(!!offer);
  return (
    <form
      className="erp-panel erp-form"
      onSubmit={(e) => {
        e.preventDefault();
        const d = new FormData(e.currentTarget);
        void form.run(() =>
          saved(
            enabled
              ? {
                  discountType: d.get("type") as "PERCENT" | "FIXED",
                  discountValue: Number(d.get("value")),
                  maxDiscount: d.get("max") ? Number(d.get("max")) : null,
                  minOrderValue: Number(d.get("min")),
                  daysBefore: Number(d.get("before")),
                  daysAfter: Number(d.get("after")),
                }
              : null,
          ),
        );
      }}
    >
      <h3 className="text-xl">{name}</h3>
      <label>
        <span>
          <input
            type="checkbox"
            checked={enabled}
            onChange={(e) => setEnabled(e.target.checked)}
          />{" "}
          {copy("erp266")}</span>
      </label>
      {enabled && (
        <>
          <DiscountFields offer={offer ?? undefined} />
          <Input
            label={copy("erp236")}
            name="min"
            type="number"
            min={0}
            step={1}
            defaultValue={offer?.minOrderValue}
            required
          />
          <Input
            label={copy("erp267")}
            name="before"
            type="number"
            min={0}
            max={366}
            step={1}
            defaultValue={offer?.daysBefore}
            required
          />
          <Input
            label={copy("erp268")}
            name="after"
            type="number"
            min={0}
            max={366}
            step={1}
            defaultValue={offer?.daysAfter}
            required
          />
        </>
      )}
      <ErpState error={form.error} />
      {form.success && <p role="status">{form.success}</p>}
      <Button type="submit" state={form.busy ? "loading" : "default"}>
        {copy("erp269")}{" "}{name}
      </Button>
    </form>
  );
}
