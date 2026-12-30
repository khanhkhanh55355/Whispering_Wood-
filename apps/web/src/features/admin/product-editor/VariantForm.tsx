"use client";
import { localDateTime } from './productEditor.helpers';
import { useState } from "react";
import { useLocale } from "@/features/account/AppProviders";
import { useAutoSku, useAutoSlug } from "../useAdmin";
import { useAuthForm } from "@/features/staff/useErp";
import { adminApi } from "@/lib/api/admin.api";
import { Button } from "@/components/ui/Button";
import { Input } from "@/components/ui/Input";
import { ErpState } from "@/components/admin/ErpUi";
import type * as C from "@/types/catalog.types";
import {
  MAX_INT,
  SLUG_PATTERN,
  failValidation,
  isValidSlug,
  optionalTrimmed,
  requireTrimmed,
} from "@/lib/validation";
export function VariantForm({
  productId,
  productSlug = "",
  existingSkus = [],
  variant,
  onDirtyChange,
  onCancel,
  saved,
}: {
  productId: string;
  productSlug?: string;
  existingSkus?: string[];
  variant: C.ProductVariant | "new";
  onDirtyChange: (dirty: boolean) => void;
  onCancel: () => void;
  saved: () => void;
}) {
  const { t: copy, label } = useLocale();
  const v = variant === "new" ? undefined : variant;
  const form = useAuthForm();
  const [remove, setRemove] = useState(false);
  const [allowOrder, setAllowOrder] = useState(v?.allowOrder ?? false);
  const [isPreOrder, setIsPreOrder] = useState(v?.isPreOrder ?? false);
  const autoSlug = useAutoSlug(v?.slug ?? "", v?.id ?? "new");
  const autoSku = useAutoSku(v?.sku ?? "", v?.id ?? "new", productSlug, existingSkus);

  return (
    <div className="erp-panel erp-form">
      <div className="erp-alert-head">
        <h3>{v ? copy("erp205") : copy("erp206")}</h3>
        <Button type="button" variant="secondary" onClick={onCancel}>
          {copy("erp315")}
        </Button>
      </div>
      <ErpState error={form.error} />
      <form
        className="erp-form"
        onChange={() => onDirtyChange(true)}
        onSubmit={(e) => {
          e.preventDefault();
          const d = new FormData(e.currentTarget);
          void form.run(async () => {
            const sku = requireTrimmed(d.get("sku"), "Vui lòng nhập mã SKU.", 255);
            if (/[\r\n\t]/.test(sku))
              failValidation("SKU không được chứa ký tự xuống dòng hoặc tab.");
            const slug = requireTrimmed(d.get("slug"), "Vui lòng nhập slug biến thể.", 200);
            if (!isValidSlug(slug))
              failValidation("Slug biến thể chỉ gồm chữ thường a-z, số 0-9 và dấu gạch ngang.");
            const nameVi = requireTrimmed(
              d.get("nameVi"),
              "Vui lòng nhập tên phiên bản tiếng Việt.",
              255,
            );
            const price = Number(d.get("price"));
            if (!Number.isInteger(price) || price < 1 || price > MAX_INT)
              failValidation(`Giá bán phải là số nguyên từ 1 đến ${MAX_INT}.`);
            const salePrice = d.get("salePrice") ? Number(d.get("salePrice")) : null;
            if (
              salePrice !== null &&
              (!Number.isInteger(salePrice) || salePrice < 1 || salePrice >= price)
            ) {
              failValidation("Giá sale phải là số nguyên dương và thấp hơn giá gốc.");
            }
            const saleStartRaw = String(d.get("saleStartAt") ?? "").trim();
            const saleEndRaw = String(d.get("saleEndAt") ?? "").trim();
            const saleStartAt = saleStartRaw ? new Date(saleStartRaw).toISOString() : null;
            const saleEndAt = saleEndRaw ? new Date(saleEndRaw).toISOString() : null;
            if (saleStartAt && saleEndAt && new Date(saleStartAt) >= new Date(saleEndAt)) {
              failValidation("Thời gian kết thúc giảm giá phải sau thời gian bắt đầu.");
            }
            const etaText = optionalTrimmed(d.get("etaText"));
            if ((allowOrder || isPreOrder) && !etaText) {
              failValidation("Biến thể Order hoặc Pre-order bắt buộc có thông tin ETA.");
            }
            const lowStockThreshold = Number(d.get("lowStockThreshold"));
            if (
              !Number.isInteger(lowStockThreshold) ||
              lowStockThreshold < 0 ||
              lowStockThreshold > MAX_INT
            ) {
              failValidation("Ngưỡng cảnh báo tồn thấp phải là số nguyên không âm.");
            }
            const cardCount = d.get("cardCount") ? Number(d.get("cardCount")) : null;
            if (
              cardCount !== null &&
              (!Number.isInteger(cardCount) || cardCount < 1 || cardCount > MAX_INT)
            ) {
              failValidation("Số lá bài phải là số nguyên dương.");
            }
            const body: C.VariantCreateInput = {
              sku,
              slug,
              nameVi,
              nameEn: optionalTrimmed(d.get("nameEn")),
              price,
              salePrice,
              saleStartAt,
              saleEndAt,
              allowOrder,
              isPreOrder,
              isActive: d.has("isActive"),
              etaText,
              etaDate: d.get("etaDate") ? String(d.get("etaDate")) : null,
              lowStockThreshold,
              isLimited: d.has("isLimited"),
              cardCount,
              cardSizeMm: optionalTrimmed(d.get("cardSizeMm")),
              paperGsm: optionalTrimmed(d.get("paperGsm")),
              cardFinish: optionalTrimmed(d.get("cardFinish")),
              edgeFinish: optionalTrimmed(d.get("edgeFinish")),
              boxType: optionalTrimmed(d.get("boxType")),
              guidebookType: d.get("guidebookType") as C.GuidebookType,
              guidebookLang: optionalTrimmed(d.get("guidebookLang")),
            };
            if (v) await adminApi.updateVariant(productId, v.id, body);
            else {
              const stockQuantity = Number(d.get("stockQuantity"));
              if (
                !Number.isInteger(stockQuantity) ||
                stockQuantity < 0 ||
                stockQuantity > MAX_INT
              ) {
                failValidation("Tồn kho ban đầu phải là số nguyên không âm.");
              }
              await adminApi.createVariant(productId, {
                ...body,
                stockQuantity,
              });
            }
            saved();
          });
        }}
      >
        <section className="erp-section-group">
          <h4 className="erp-section-title">{copy("erpVariantSectionIdentity")}</h4>
          <div className="erp-grid">
            <Input
              name="nameVi"
              label={copy("erp119")}
              defaultValue={v?.nameVi ?? ""}
              onChange={(e) => {
                const nameEn =
                  (e.currentTarget.form?.elements.namedItem("nameEn") as HTMLInputElement | null)
                    ?.value ?? "";
                autoSlug.syncFromSource(e.target.value, nameEn);
                autoSku.syncFromSource(nameEn, e.target.value);
              }}
              maxLength={255}
              required
            />
            <Input
              name="nameEn"
              label={copy("erp120")}
              maxLength={255}
              defaultValue={v?.nameEn ?? ""}
              onChange={(e) => {
                const nameVi =
                  (e.currentTarget.form?.elements.namedItem("nameVi") as HTMLInputElement | null)
                    ?.value ?? "";
                autoSlug.syncFromSource(nameVi, e.target.value);
                autoSku.syncFromSource(e.target.value, nameVi);
              }}
            />
          </div>
          <div className="erp-grid">
            <Input
              name="sku"
              label={copy("erp54")}
              value={autoSku.sku}
              onChange={(e) => autoSku.onSkuChange(e.target.value)}
              placeholder={
                productSlug ? `${productSlug.toUpperCase()}-STANDARD` : "MONSOON-TAROT-STANDARD"
              }
              hint={copy("skuAutoHint")}
              maxLength={255}
              required
            />
            <Input
              name="slug"
              label={copy("erp207")}
              value={autoSlug.slug}
              onChange={(e) => autoSlug.onSlugChange(e.target.value)}
              placeholder="standard-edition"
              hint={copy("urlNameHint")}
              pattern={SLUG_PATTERN}
              maxLength={200}
              required
            />
          </div>
        </section>

        <section className="erp-section-group">
          <h4 className="erp-section-title">{copy("erpVariantSectionPricing")}</h4>
          <div className="erp-grid">
            <Input
              label={copy("erp214")}
              name="price"
              type="number"
              min={1}
              max={MAX_INT}
              step={1}
              defaultValue={v?.price}
              required
            />
            <Input
              label={copy("erp215")}
              name="salePrice"
              type="number"
              min={1}
              max={MAX_INT}
              step={1}
              defaultValue={v?.salePrice ?? ""}
            />
          </div>
          <div className="erp-grid">
            <Input
              label={copy("erp217")}
              name="saleStartAt"
              type="datetime-local"
              defaultValue={localDateTime(v?.saleStartAt)}
            />
            <Input
              label={copy("erp216")}
              name="saleEndAt"
              type="datetime-local"
              defaultValue={localDateTime(v?.saleEndAt)}
            />
          </div>
          <div className="erp-grid">
            {!v && (
              <Input
                label={copy("erp223")}
                name="stockQuantity"
                type="number"
                min={0}
                max={MAX_INT}
                step={1}
                defaultValue={0}
                required
              />
            )}
            <Input
              label={copy("erp219")}
              name="lowStockThreshold"
              type="number"
              min={0}
              max={MAX_INT}
              step={1}
              defaultValue={v?.lowStockThreshold ?? 0}
              required
            />
          </div>
          <div className="erp-grid">
            <Input
              name="etaText"
              label={copy("erp170")}
              maxLength={255}
              required={allowOrder || isPreOrder}
              defaultValue={v?.etaText ?? ""}
            />
            <Input
              label={copy("erp218")}
              name="etaDate"
              type="date"
              defaultValue={v?.etaDate?.slice(0, 10) ?? ""}
            />
          </div>
          <div className="erp-actions">
            {(["isActive", "isLimited"] as const).map((name, i) => (
              <label key={name}>
                <span>
                  <input
                    name={name}
                    type="checkbox"
                    defaultChecked={v?.[name] ?? name === "isActive"}
                  />{" "}
                  {[copy("erp89"), copy("erp222")][i]}
                </span>
              </label>
            ))}
            <label>
              <span>
                <input
                  name="allowOrder"
                  type="checkbox"
                  checked={allowOrder}
                  onChange={(e) => setAllowOrder(e.target.checked)}
                />{" "}
                {copy("allowIncoming")}
              </span>
            </label>
            <label>
              <span>
                <input
                  name="isPreOrder"
                  type="checkbox"
                  checked={isPreOrder}
                  onChange={(e) => setIsPreOrder(e.target.checked)}
                />{" "}
                {copy("PRE_ORDER")}
              </span>
            </label>
          </div>
        </section>

        <section className="erp-section-group">
          <h4 className="erp-section-title">{copy("erpVariantSectionSpecs")}</h4>
          <div className="erp-grid">
            <Input
              label={copy("erp220")}
              name="cardCount"
              type="number"
              min={1}
              max={MAX_INT}
              step={1}
              defaultValue={v?.cardCount ?? ""}
            />
            <Input
              name="cardSizeMm"
              label={copy("erp208")}
              maxLength={255}
              defaultValue={v?.cardSizeMm ?? ""}
            />
          </div>
          <div className="erp-grid">
            <Input
              name="paperGsm"
              label={copy("erp209")}
              maxLength={255}
              defaultValue={v?.paperGsm ?? ""}
            />
            <Input
              name="cardFinish"
              label={copy("erp210")}
              maxLength={255}
              defaultValue={v?.cardFinish ?? ""}
            />
          </div>
          <div className="erp-grid">
            <Input
              name="edgeFinish"
              label={copy("erp211")}
              maxLength={255}
              defaultValue={v?.edgeFinish ?? ""}
            />
            <Input
              name="boxType"
              label={copy("erp212")}
              maxLength={255}
              defaultValue={v?.boxType ?? ""}
            />
          </div>
          <div className="erp-grid">
            <label>
              {copy("erp221")}
              <select
                className="ww-input"
                name="guidebookType"
                defaultValue={v?.guidebookType ?? "NONE"}
              >
                {["PRINTED", "QR_PDF", "NONE"].map((x) => (
                  <option key={x} value={x}>
                    {label(x)}
                  </option>
                ))}
              </select>
            </label>
            <Input
              name="guidebookLang"
              label={copy("erp213")}
              maxLength={255}
              defaultValue={v?.guidebookLang ?? ""}
            />
          </div>
        </section>
        <div className="erp-actions">
          <Button type="submit" state={form.busy ? "loading" : "default"}>
            {copy("erp224")}
          </Button>
        </div>
      </form>
      {v && (
        <div className="erp-panel erp-form">
          <h4>{copy("erpVariantStockSection")}</h4>
          <p className="ww-muted">
            {copy("erp225")} {v.stockQuantity}
            {copy("erp226")}
          </p>
          <form
            className="erp-form"
            onChange={() => onDirtyChange(true)}
            onSubmit={(e) => {
              e.preventDefault();
              const d = new FormData(e.currentTarget);
              void form.run(async () => {
                const delta = Number(d.get("delta"));
                const nextStock = v.stockQuantity + delta;
                if (
                  !Number.isInteger(delta) ||
                  delta === 0 ||
                  nextStock < 0 ||
                  nextStock > MAX_INT
                ) {
                  failValidation(
                    `Mức điều chỉnh tồn kho phải là số nguyên khác 0 và giữ tồn trong khoảng 0–${MAX_INT}.`,
                  );
                }
                const reason = requireTrimmed(
                  d.get("reason"),
                  "Vui lòng nhập lý do điều chỉnh tồn kho.",
                  1000,
                );
                await adminApi.adjustInventory({
                  variantId: v.id,
                  delta,
                  reason,
                });
                saved();
              });
            }}
          >
            <div className="erp-grid">
              <Input
                label={copy("erp227")}
                name="delta"
                type="number"
                min={-v.stockQuantity}
                max={MAX_INT - v.stockQuantity}
                step={1}
                required
              />
              <Input label={copy("erp228")} name="reason" maxLength={1000} required />
            </div>
            <div className="erp-actions">
              <Button type="submit" disabled={form.busy}>
                {copy("erp229")}
              </Button>
              <Button type="button" variant="secondary" onClick={() => setRemove(true)}>
                {copy("erp230")}
              </Button>
              {remove && (
                <Button
                  type="button"
                  disabled={form.busy}
                  onClick={() => {
                    void form.run(async () => {
                      await adminApi.deleteVariant(productId, v.id);
                      saved();
                    });
                  }}
                >
                  {copy("erp202")}
                </Button>
              )}
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
