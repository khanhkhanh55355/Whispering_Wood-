"use client";
import { useLocale } from "@/features/account/AppProviders";
import { useEffect, useState } from "react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { adminApi } from "@/lib/api/admin.api";
import { useAdminResource } from "./useAdmin";
import { useAuthForm } from "@/features/staff/useErp";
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
import { MAX_INT, VOUCHER_CODE_PATTERN, failValidation, isValidVoucherCode, requireTrimmed } from "@/lib/validation";
import type {
  Voucher,
  VoucherInput,
  BirthdayOffer,
  StoreSetting,
} from "@/types/catalog.types";

type PromotionsTab = "vouchers" | "offers";
const PROMO_TABS: PromotionsTab[] = ["vouchers", "offers"];

export function PromotionsPage() {
  const { t: copy, locale } = useLocale();
  const params = useSearchParams();
  const router = useRouter();
  const path = usePathname();
  const tabParam = params.get("tab");
  const activeTab: PromotionsTab =
    tabParam && PROMO_TABS.includes(tabParam as PromotionsTab)
      ? (tabParam as PromotionsTab)
      : "vouchers";
  const selectTab = (nextTab: PromotionsTab) => {
    const next = new URLSearchParams(params.toString());
    if (nextTab === "vouchers") next.delete("tab");
    else next.set("tab", nextTab);
    const qs = next.toString();
    router.replace(qs ? `${path}?${qs}` : path, { scroll: false });
  };
  const [page, setPage] = useState(1);
  const list = useAdminResource(
    () => adminApi.list("vouchers", { page }),
    `vouchers:${page}`,
    activeTab === "vouchers",
  );
  const settings = useAdminResource(
    adminApi.settings,
    "offers",
    activeTab === "offers",
  );
  const [selected, setSelected] = useState<Voucher | "new" | null>(null);
  return (
    <>
      <ErpHeading title={copy("erp231")}>
        {activeTab === "vouchers" && (
          <Button onClick={() => setSelected("new")}>{copy("erp232")}</Button>
        )}
      </ErpHeading>
      <ErpTabs
        label={copy("erpTabAria")}
        active={activeTab}
        onSelect={selectTab}
        tabs={[
          { key: "vouchers", label: copy("erpPromoTabVouchers") },
          { key: "offers", label: copy("erpPromoTabOffers") },
        ]}
      />
      {activeTab === "vouchers" && (
        <>
          <p className="erp-panel">{copy("erp233")}</p>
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
                          <div className="erp-status-stack">
                            <strong>{v.code}</strong>
                            <StatusBadge tone={v.isActive ? "celestial" : "rose"}>
                              {v.isActive ? copy("erp238") : copy("erp239")}
                            </StatusBadge>
                          </div>
                        </td>
                        <td>
                          {v.discountValue}
                          {v.discountType === "PERCENT" ? "%" : "đ"}
                          <br />
                          {copy("erp240")} {v.maxDiscount ?? "—"}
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
                            {copy("erp242")}
                          </Button>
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
        </>
      )}
      {activeTab === "offers" && (
        <>
          <ErpState {...settings} />
          {settings.data && (
            <OfferSettings
              key={settings.data.data.updatedAt}
              settings={settings.data.data}
              saved={settings.retry}
            />
          )}
        </>
      )}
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
  const [scope, setScope] = useState<VoucherInput["scope"]>(v?.scope ?? "ALL");
  const [targetIds, setTargetIds] = useState<string[]>(v?.scopeTargetIds ?? []);
  const [targetLabels, setTargetLabels] = useState<Record<string, string>>({});
  const [productPage, setProductPage] = useState(1);
  const [productFilter, setProductFilter] = useState("");
  const categories = useAdminResource(
    () => adminApi.list("categories", { limit: 100 }),
    "voucher-categories",
    scope === "CATEGORY",
  );
  const products = useAdminResource(
    () => adminApi.list("products", { page: productPage, limit: 24 }),
    `voucher-products:${productPage}`,
    scope === "PRODUCT",
  );

  useEffect(() => {
    if (!categories.data) return;
    setTargetLabels((prev) => {
      const next = { ...prev };
      for (const cat of categories.data!.data) {
        next[cat.id] = `${label(cat.code)} (${cat.slug})`;
      }
      return next;
    });
  }, [categories.data, label]);

  useEffect(() => {
    if (!products.data) return;
    setTargetLabels((prev) => {
      const next = { ...prev };
      for (const prod of products.data!.data) {
        next[prod.id] = `${prod.titleVi} (${prod.slug})`;
      }
      return next;
    });
  }, [products.data]);

  const toggleTarget = (id: string, display: string) => {
    setTargetLabels((prev) => ({ ...prev, [id]: display }));
    setTargetIds((prev) =>
      prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id],
    );
  };

  const filteredProducts = (products.data?.data ?? []).filter((prod) => {
    const term = productFilter.trim().toLowerCase();
    if (!term) return true;
    return `${prod.titleVi} ${prod.titleEn} ${prod.slug}`
      .toLowerCase()
      .includes(term);
  });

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
      size="lg"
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
          void form.run(async () => {
            const code = requireTrimmed(d.get("code"), "Vui lòng nhập mã giảm giá.", 64).toUpperCase();
            if (!isValidVoucherCode(code)) failValidation("Mã giảm giá chỉ gồm chữ, số, dấu gạch ngang hoặc gạch dưới.");
            const discountType = d.get("type") as "PERCENT" | "FIXED";
            const discountValue = Number(d.get("value"));
            const maxDiscount = d.get("max") ? Number(d.get("max")) : null;
            if (!Number.isInteger(discountValue) || discountValue < 1 || discountValue > (discountType === "PERCENT" ? 100 : MAX_INT)) {
              failValidation(discountType === "PERCENT" ? "Phần trăm giảm phải là số nguyên từ 1 đến 100." : `Mức giảm phải là số nguyên từ 1 đến ${MAX_INT}.`);
            }
            if (discountType === "PERCENT" && (!maxDiscount || !Number.isInteger(maxDiscount) || maxDiscount < 1 || maxDiscount > MAX_INT)) {
              failValidation("Voucher giảm theo % bắt buộc nhập số tiền giảm tối đa hợp lệ.");
            }
            if (maxDiscount !== null && (!Number.isInteger(maxDiscount) || maxDiscount < 1 || maxDiscount > MAX_INT)) {
              failValidation(`Số tiền giảm tối đa phải là số nguyên từ 1 đến ${MAX_INT}.`);
            }
            const minOrderValue = Number(d.get("min"));
            if (!Number.isInteger(minOrderValue) || minOrderValue < 0 || minOrderValue > MAX_INT) failValidation("Giá trị đơn tối thiểu không hợp lệ.");
            const usageLimit = d.get("usage") ? Number(d.get("usage")) : null;
            if (usageLimit !== null && (!Number.isInteger(usageLimit) || usageLimit < 1 || usageLimit > MAX_INT)) failValidation("Giới hạn tổng lượt sử dụng không hợp lệ.");
            const perUserLimit = Number(d.get("perUser"));
            if (!Number.isInteger(perUserLimit) || perUserLimit < 1 || perUserLimit > MAX_INT) failValidation("Giới hạn mỗi tài khoản không hợp lệ.");
            if (scope !== "ALL" && targetIds.length === 0) failValidation("Vui lòng chọn ít nhất một danh mục hoặc sản phẩm áp dụng.");
            const startDate = new Date(String(d.get("start")));
            const endDate = new Date(String(d.get("end")));
            if (Number.isNaN(startDate.getTime()) || Number.isNaN(endDate.getTime()) || endDate <= startDate) {
              failValidation("Thời gian kết thúc phải sau thời gian bắt đầu.");
            }
            const body: VoucherInput = {
              code,
              discountType,
              discountValue,
              maxDiscount,
              minOrderValue,
              scope,
              scopeTargetIds: scope === "ALL" ? null : targetIds,
              usageLimit,
              perUserLimit,
              startAt: startDate.toISOString(),
              endAt: endDate.toISOString(),
              isActive: d.has("active"),
              excludeSaleItems: true,
            };
            if (v) await adminApi.updateVoucher(v.id, body);
            else await adminApi.createVoucher(body);
            saved();
          });
        }}
      >
        <ErpState error={form.error} />
        <Input label={copy("erp245")} name="code" defaultValue={v?.code} pattern={VOUCHER_CODE_PATTERN} maxLength={64} required />
        <DiscountFields offer={v} />
        <Input
          label={copy("erp246")}
          name="min"
          type="number"
          min={0}
          max={MAX_INT}
          step={1}
          defaultValue={v?.minOrderValue ?? 0}
          required
        />
        <label>
          {copy("erp247")}
          <select
            className="ww-input"
            name="scope"
            value={scope}
            onChange={(e) => {
              const nextScope = e.target.value as VoucherInput["scope"];
              setScope(nextScope);
              setTargetIds([]);
              setProductPage(1);
              setProductFilter("");
            }}
          >
            {["ALL", "CATEGORY", "PRODUCT"].map((x) => (
              <option key={x} value={x}>
                {label(x)}
              </option>
            ))}
          </select>
        </label>
        {scope !== "ALL" && (
          <div className="erp-panel erp-form">
            <div className="erp-alert-head">
              <strong>
                {copy("erpScopeTargetsTitle")} ({targetIds.length})
              </strong>
              {targetIds.length > 0 && (
                <Button
                  type="button"
                  variant="secondary"
                  onClick={() => setTargetIds([])}
                >
                  {copy("erpScopeClearAll")}
                </Button>
              )}
            </div>
            {targetIds.length > 0 && (
              <div className="erp-actions">
                {targetIds.map((id) => (
                  <button
                    key={id}
                    type="button"
                    className="erp-tab"
                    onClick={() =>
                      setTargetIds((prev) => prev.filter((item) => item !== id))
                    }
                  >
                    <span>{targetLabels[id] ?? id}</span>
                    <span aria-hidden="true">×</span>
                  </button>
                ))}
              </div>
            )}
            {scope === "CATEGORY" && (
              <>
                <ErpState {...categories} />
                <div className="erp-picker-list">
                  {categories.data?.data.map((cat) => {
                    const display = `${label(cat.code)} (${cat.slug})`;
                    return (
                      <label key={cat.id} className="erp-picker-item">
                        <span>
                          <input
                            type="checkbox"
                            checked={targetIds.includes(cat.id)}
                            onChange={() => toggleTarget(cat.id, display)}
                          />{" "}
                          {display}
                        </span>
                      </label>
                    );
                  })}
                </div>
              </>
            )}
            {scope === "PRODUCT" && (
              <>
                <input
                  type="search"
                  className="ww-input"
                  placeholder={copy("erpScopeFilterProducts")}
                  value={productFilter}
                  onChange={(e) => setProductFilter(e.target.value)}
                />
                <ErpState {...products} />
                <div className="erp-picker-list">
                  {filteredProducts.map((prod) => {
                    const display = `${prod.titleVi} (${prod.slug})`;
                    return (
                      <label key={prod.id} className="erp-picker-item">
                        <span>
                          <input
                            type="checkbox"
                            checked={targetIds.includes(prod.id)}
                            onChange={() => toggleTarget(prod.id, display)}
                          />{" "}
                          {display}
                        </span>
                      </label>
                    );
                  })}
                  {products.data && !filteredProducts.length && (
                    <p className="ww-muted">{copy("erp166")}</p>
                  )}
                </div>
                {products.data && (
                  <Pager
                    page={productPage}
                    onPage={setProductPage}
                    total={products.data.meta?.total ?? 0}
                  />
                )}
              </>
            )}
          </div>
        )}
        <div className="erp-grid">
          <Input
            label={copy("erp249")}
            name="usage"
            type="number"
            min={1}
            max={MAX_INT}
            step={1}
            defaultValue={v?.usageLimit ?? ""}
          />
          <Input
            label={copy("erp250")}
            name="perUser"
            type="number"
            min={1}
            max={MAX_INT}
            step={1}
            defaultValue={v?.perUserLimit ?? 1}
            required
          />
        </div>
        <div className="erp-grid">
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
        </div>
        <label>
          <span>
            <input
              type="checkbox"
              name="active"
              defaultChecked={v?.isActive ?? false}
            />{" "}
            {copy("erp253")}
          </span>
        </label>
        <Button type="submit" state={form.busy ? "loading" : "default"}>
          {copy("erp254")}
        </Button>
        {v && (
          <>
            <Button
              type="button"
              variant="secondary"
              onClick={() => setRemove(true)}
            >
              {copy("erp255")}
            </Button>
            {remove && (
              <Button
                type="button"
                disabled={form.busy}
                onClick={() => {
                  void form.run(async () => {
                    await adminApi.deleteVoucher(v.id);
                    saved();
                  });
                }}
              >
                {copy("erp202")}
              </Button>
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
  const [discountType, setDiscountType] = useState(offer?.discountType ?? "PERCENT");
  const isPercent = discountType === "PERCENT";
  return (
    <>
      <label>
        {copy("erp256")}<select
          className="ww-input"
          name="type"
          value={discountType}
          onChange={(e) => setDiscountType(e.target.value)}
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
        max={isPercent ? 100 : MAX_INT}
        step={1}
        defaultValue={offer?.discountValue}
        required
      />
      <Input
        label={copy("erp260")}
        name="max"
        type="number"
        min={1}
        max={MAX_INT}
        step={1}
        defaultValue={offer?.maxDiscount ?? ""}
        required={isPercent}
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
        void form.run(async () => {
          if (!enabled) {
            await saved(null);
            return;
          }
          const discountType = d.get("type") as "PERCENT" | "FIXED";
          const discountValue = Number(d.get("value"));
          const maxDiscount = d.get("max") ? Number(d.get("max")) : null;
          if (!Number.isInteger(discountValue) || discountValue < 1 || discountValue > (discountType === "PERCENT" ? 100 : MAX_INT)) {
            failValidation(discountType === "PERCENT" ? "Phần trăm giảm phải từ 1 đến 100." : `Mức giảm phải từ 1 đến ${MAX_INT}.`);
          }
          if (discountType === "PERCENT" && (!maxDiscount || !Number.isInteger(maxDiscount) || maxDiscount < 1 || maxDiscount > MAX_INT)) {
            failValidation("Ưu đãi giảm theo % bắt buộc có mức giảm tối đa.");
          }
          const minOrderValue = Number(d.get("min"));
          if (!Number.isInteger(minOrderValue) || minOrderValue < 0 || minOrderValue > MAX_INT) failValidation("Giá trị đơn tối thiểu không hợp lệ.");
          const daysBefore = Number(d.get("before"));
          const daysAfter = Number(d.get("after"));
          if (!Number.isInteger(daysBefore) || daysBefore < 0 || daysBefore > 366 || !Number.isInteger(daysAfter) || daysAfter < 0 || daysAfter > 366) {
            failValidation("Số ngày trước/sau sinh nhật phải từ 0 đến 366.");
          }
          await saved({
            discountType,
            discountValue,
            maxDiscount,
            minOrderValue,
            daysBefore,
            daysAfter,
          });
        });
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
            max={MAX_INT}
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
