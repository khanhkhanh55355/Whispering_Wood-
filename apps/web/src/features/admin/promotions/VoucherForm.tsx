"use client";
import { useLocale } from "@/features/account/AppProviders";
import { useEffect, useState } from "react";
import { adminApi } from "@/lib/api/admin.api";
import { useAdminResource } from "../useAdmin";
import { useAuthForm } from "@/features/staff/useErp";
import { ErpState, Pager } from "@/components/admin/ErpUi";
import { Button } from "@/components/ui/Button";
import { Input } from "@/components/ui/Input";
import { Modal } from "@/components/ui/Modal";
import {
  MAX_INT,
  VOUCHER_CODE_PATTERN,
  failValidation,
  isValidVoucherCode,
  requireTrimmed,
} from "@/lib/validation";
import { emitToast } from "@/lib/toast";
import type { Voucher, VoucherInput } from "@/types/catalog.types";
import { DiscountFields } from "./OfferSettingsPanel";

function randomVoucherCode() {
  const chars = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
  let out = "WW-";
  for (let i = 0; i < 6; i++) out += chars[Math.floor(Math.random() * chars.length)];
  return out;
}

export function VoucherForm({
  voucher,
  duplicateFrom,
  close,
  saved,
}: {
  voucher: Voucher | "new";
  duplicateFrom?: Voucher;
  close: () => void;
  saved: () => void;
}) {
  const { t: copy, label } = useLocale();
  const v = voucher === "new" ? undefined : voucher;
  const seed = v ?? duplicateFrom;
  const form = useAuthForm();
  const [remove, setRemove] = useState(false);
  const [codeValue, setCodeValue] = useState(
    v ? v.code : duplicateFrom ? `${duplicateFrom.code}_COPY` : "",
  );
  const [scope, setScope] = useState<VoucherInput["scope"]>(seed?.scope ?? "ALL");
  const [targetIds, setTargetIds] = useState<string[]>(seed?.scopeTargetIds ?? []);
  const [targetLabels, setTargetLabels] = useState<Record<string, string>>({});
  const [productPage, setProductPage] = useState(1);
  const [productFilter, setProductFilter] = useState("");
  const categories = useAdminResource(
    () => adminApi.list("categories", { limit: 100 }),
    "voucher-categories",
    scope === "CATEGORY",
  );
  const products = useAdminResource(
    () =>
      adminApi.products({
        page: productPage,
        limit: 20,
        q: productFilter.trim() || undefined,
      }),
    `voucher-products:${productPage}:${productFilter.trim()}`,
    scope === "PRODUCT",
    { keepPreviousData: true },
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

  const filteredProducts = products.data?.data ?? [];

  const local = (s?: string) =>
    s
      ? new Date(new Date(s).getTime() - new Date(s).getTimezoneOffset() * 60000)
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
            const code = requireTrimmed(
              d.get("code"),
              "Vui lòng nhập mã giảm giá.",
              64,
            ).toUpperCase();
            if (!isValidVoucherCode(code))
              failValidation("Mã giảm giá chỉ gồm chữ, số, dấu gạch ngang hoặc gạch dưới.");
            const discountType = d.get("type") as "PERCENT" | "FIXED";
            const discountValue = Number(d.get("value"));
            const maxDiscount = d.get("max") ? Number(d.get("max")) : null;
            if (
              !Number.isInteger(discountValue) ||
              discountValue < 1 ||
              discountValue > (discountType === "PERCENT" ? 100 : MAX_INT)
            ) {
              failValidation(
                discountType === "PERCENT"
                  ? "Phần trăm giảm phải là số nguyên từ 1 đến 100."
                  : `Mức giảm phải là số nguyên từ 1 đến ${MAX_INT}.`,
              );
            }
            if (
              discountType === "PERCENT" &&
              (!maxDiscount ||
                !Number.isInteger(maxDiscount) ||
                maxDiscount < 1 ||
                maxDiscount > MAX_INT)
            ) {
              failValidation("Voucher giảm theo % bắt buộc nhập số tiền giảm tối đa hợp lệ.");
            }
            if (
              maxDiscount !== null &&
              (!Number.isInteger(maxDiscount) || maxDiscount < 1 || maxDiscount > MAX_INT)
            ) {
              failValidation(`Số tiền giảm tối đa phải là số nguyên từ 1 đến ${MAX_INT}.`);
            }
            const minOrderValue = Number(d.get("min"));
            if (!Number.isInteger(minOrderValue) || minOrderValue < 0 || minOrderValue > MAX_INT)
              failValidation("Giá trị đơn tối thiểu không hợp lệ.");
            const usageLimit = d.get("usage") ? Number(d.get("usage")) : null;
            if (
              usageLimit !== null &&
              (!Number.isInteger(usageLimit) || usageLimit < 1 || usageLimit > MAX_INT)
            )
              failValidation("Giới hạn tổng lượt sử dụng không hợp lệ.");
            const perUserLimit = Number(d.get("perUser"));
            if (!Number.isInteger(perUserLimit) || perUserLimit < 1 || perUserLimit > MAX_INT)
              failValidation("Giới hạn mỗi tài khoản không hợp lệ.");
            if (scope !== "ALL" && targetIds.length === 0)
              failValidation("Vui lòng chọn ít nhất một danh mục hoặc sản phẩm áp dụng.");
            const startDate = new Date(String(d.get("start")));
            const endDate = new Date(String(d.get("end")));
            if (
              Number.isNaN(startDate.getTime()) ||
              Number.isNaN(endDate.getTime()) ||
              endDate <= startDate
            ) {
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
            emitToast({ message: copy("erpToastSaved"), tone: "celestial" });
            saved();
          });
        }}
      >
        <ErpState error={form.error} />
        <div className="erp-voucher-code-row">
          <Input
            label={copy("erp245")}
            name="code"
            value={codeValue}
            onChange={(e) => setCodeValue(e.target.value.toUpperCase())}
            pattern={VOUCHER_CODE_PATTERN}
            maxLength={64}
            required
          />
          {!v && (
            <Button
              type="button"
              variant="secondary"
              onClick={() => setCodeValue(randomVoucherCode())}
            >
              {copy("erpVoucherGenerateCode")}
            </Button>
          )}
        </div>
        <DiscountFields offer={seed} warnPercentOver5 />
        <Input
          label={copy("erp246")}
          name="min"
          type="number"
          min={0}
          max={MAX_INT}
          step={1}
          defaultValue={seed?.minOrderValue ?? 0}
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
                <Button type="button" variant="secondary" onClick={() => setTargetIds([])}>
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
                    onClick={() => setTargetIds((prev) => prev.filter((item) => item !== id))}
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
                  onChange={(e) => {
                    setProductFilter(e.target.value);
                    setProductPage(1);
                  }}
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
            defaultValue={seed?.usageLimit ?? ""}
          />
          <Input
            label={copy("erp250")}
            name="perUser"
            type="number"
            min={1}
            max={MAX_INT}
            step={1}
            defaultValue={seed?.perUserLimit ?? 1}
            required
          />
        </div>
        <div className="erp-grid">
          <Input
            label={copy("erp251")}
            name="start"
            type="datetime-local"
            defaultValue={local(seed?.startAt)}
            required
          />
          <Input
            label={copy("erp252")}
            name="end"
            type="datetime-local"
            defaultValue={local(seed?.endAt)}
            required
          />
        </div>
        <label>
          <span>
            <input type="checkbox" name="active" defaultChecked={v ? v.isActive : false} />{" "}
            {copy("erp253")}
          </span>
        </label>
        <Button type="submit" state={form.busy ? "loading" : "default"}>
          {copy("erp254")}
        </Button>
        {v && (
          <>
            <Button type="button" variant="secondary" onClick={() => setRemove(true)}>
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
