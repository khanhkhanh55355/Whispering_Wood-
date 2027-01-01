"use client";
import { useState } from "react";
import { useLocale } from "@/features/account/AppProviders";
import { useAuthForm } from "@/features/staff/useErp";
import { adminApi } from "@/lib/api/admin.api";
import { emitToast } from "@/lib/toast";
import { Modal } from "@/components/ui/Modal";
import { Button } from "@/components/ui/Button";
import { Input } from "@/components/ui/Input";
import { ErpState, StatusBadge } from "@/components/admin/ErpUi";
import { MAX_INT, failValidation, optionalTrimmed, requireTrimmed } from "@/lib/validation";
import type * as C from "@/types/catalog.types";

export interface QuickVariantTarget {
  productId: string;
  productTitle: string;
  variant: C.CatalogVariant;
}

const QUICK_DELTAS = [-1, 1, 5, 10] as const;

export function QuickStockModal({
  target,
  onClose,
  onSaved,
}: {
  target: QuickVariantTarget;
  onClose: () => void;
  onSaved: (productId: string) => void;
}) {
  const { t: copy } = useLocale();
  const form = useAuthForm();
  const [mode, setMode] = useState<"adjust" | "set">("adjust");
  const [deltaInput, setDeltaInput] = useState("1");
  const [targetInput, setTargetInput] = useState(String(target.variant.stockQuantity));
  const [reason, setReason] = useState(() => copy("erpInvReasonRestock"));

  const current = target.variant.stockQuantity;
  const computedDelta =
    mode === "adjust"
      ? Number(deltaInput)
      : Number(targetInput) - current;
  const afterStock = Number.isInteger(computedDelta) ? current + computedDelta : current;
  const validPreview =
    Number.isInteger(computedDelta) &&
    computedDelta !== 0 &&
    afterStock >= 0 &&
    afterStock <= MAX_INT;

  const reasonPresets = [
    copy("erpInvReasonRestock"),
    copy("erpInvReasonAudit"),
    copy("erpInvReasonDamaged"),
    copy("erpInvReasonReturn"),
  ];

  const applyDeltaPreset = (step: number) => {
    setMode("adjust");
    const parsed = Number(deltaInput);
    const next = Number.isInteger(parsed) ? parsed + step : step;
    setDeltaInput(String(next));
  };

  return (
    <Modal
      open
      size="md"
      title={`${copy("erpInvQuickStockTitle")} · ${target.variant.sku}`}
      onClose={() => {
        if (!form.busy) onClose();
      }}
    >
      <form
        className="erp-form"
        onSubmit={(e) => {
          e.preventDefault();
          void form.run(async () => {
            if (!Number.isInteger(computedDelta) || computedDelta === 0) {
              failValidation(copy("erpInvStockNoChange"));
            }
            if (afterStock < 0 || afterStock > MAX_INT) {
              failValidation(`Mức điều chỉnh tồn kho phải giữ tồn trong khoảng 0–${MAX_INT}.`);
            }
            const cleanReason = requireTrimmed(reason, "Vui lòng nhập lý do điều chỉnh tồn kho.", 1000);
            await adminApi.adjustInventory({
              variantId: target.variant.id,
              delta: computedDelta,
              reason: cleanReason,
            });
            emitToast({ message: copy("erpInvQuickStockSavedToast"), tone: "celestial" });
            onSaved(target.productId);
            onClose();
          });
        }}
      >
        <p className="ww-muted">
          <strong>{target.productTitle}</strong> · {target.variant.nameVi}
        </p>
        <ErpState error={form.error} />

        <div className="erp-segmented" role="group" aria-label={copy("erpInvQuickStockTitle")}>
          <button
            type="button"
            className="erp-segmented-btn"
            aria-pressed={mode === "adjust"}
            onClick={() => setMode("adjust")}
          >
            {copy("erpInvModeAdjust")}
          </button>
          <button
            type="button"
            className="erp-segmented-btn"
            aria-pressed={mode === "set"}
            onClick={() => {
              setMode("set");
              setTargetInput(String(current));
            }}
          >
            {copy("erpInvModeSet")}
          </button>
        </div>

        <div className="erp-panel erp-quick-stock-preview">
          <div>
            <small className="ww-muted">{copy("erpInvCurrentStock")}</small>
            <strong className="tabular-nums">{current}</strong>
          </div>
          <span className="erp-quick-stock-arrow" aria-hidden="true">→</span>
          <div>
            <small className="ww-muted">{copy("erpInvAfterStock")}</small>
            <strong className="tabular-nums" data-invalid={!validPreview ? "true" : undefined}>
              {Number.isFinite(afterStock) ? afterStock : "—"}
            </strong>
          </div>
          {Number.isInteger(computedDelta) && computedDelta !== 0 && (
            <StatusBadge tone={computedDelta > 0 ? "celestial" : "rose"}>
              {computedDelta > 0 ? `+${computedDelta}` : String(computedDelta)}
            </StatusBadge>
          )}
        </div>

        {mode === "adjust" ? (
          <>
            <div className="erp-actions">
              {QUICK_DELTAS.map((step) => (
                <Button
                  key={step}
                  type="button"
                  variant="secondary"
                  disabled={form.busy}
                  onClick={() => applyDeltaPreset(step)}
                >
                  {step > 0 ? `+${step}` : String(step)}
                </Button>
              ))}
            </div>
            <Input
              label={copy("erp227")}
              name="delta"
              type="number"
              min={-current}
              max={MAX_INT - current}
              step={1}
              value={deltaInput}
              onChange={(e) => setDeltaInput(e.target.value)}
              required
            />
          </>
        ) : (
          <Input
            label={copy("erpInvTargetStock")}
            name="targetStock"
            type="number"
            min={0}
            max={MAX_INT}
            step={1}
            value={targetInput}
            onChange={(e) => setTargetInput(e.target.value)}
            required
          />
        )}

        <div className="erp-form-tight">
          <small className="ww-muted">{copy("erpInvReasonQuick")}</small>
          <div className="erp-chip-row">
            {reasonPresets.map((preset) => (
              <button
                key={preset}
                type="button"
                className="erp-chip-btn"
                data-active={reason === preset ? "true" : undefined}
                onClick={() => setReason(preset)}
              >
                {preset}
              </button>
            ))}
          </div>
        </div>

        <Input
          label={copy("erp228")}
          name="reason"
          maxLength={1000}
          value={reason}
          onChange={(e) => setReason(e.target.value)}
          required
        />

        <div className="erp-actions">
          <Button type="submit" disabled={!validPreview} state={form.busy ? "loading" : "default"}>
            {copy("erp229")}
          </Button>
          <Button type="button" variant="secondary" disabled={form.busy} onClick={onClose}>
            {copy("close")}
          </Button>
        </div>
      </form>
    </Modal>
  );
}

export function QuickPriceEtaModal({
  target,
  onClose,
  onSaved,
}: {
  target: QuickVariantTarget;
  onClose: () => void;
  onSaved: (productId: string) => void;
}) {
  const { t: copy, locale } = useLocale();
  const form = useAuthForm();
  const v = target.variant;
  const [price, setPrice] = useState(String(v.price));
  const [salePrice, setSalePrice] = useState(v.salePrice !== null ? String(v.salePrice) : "");
  const [allowOrder, setAllowOrder] = useState(v.allowOrder);
  const [isPreOrder, setIsPreOrder] = useState(v.isPreOrder);
  const [isActive, setIsActive] = useState(v.isActive);
  const [etaText, setEtaText] = useState(v.etaText ?? "");
  const [etaDate, setEtaDate] = useState(v.etaDate?.slice(0, 10) ?? "");

  const numPrice = Number(price);
  const numSale = salePrice.trim() ? Number(salePrice) : null;
  const discountPct =
    numSale !== null && Number.isInteger(numPrice) && numPrice > 0 && numSale > 0 && numSale < numPrice
      ? Math.round(((numPrice - numSale) / numPrice) * 100)
      : null;

  return (
    <Modal
      open
      size="md"
      title={`${copy("erpInvQuickPriceTitle")} · ${v.sku}`}
      onClose={() => {
        if (!form.busy) onClose();
      }}
    >
      <form
        className="erp-form"
        onSubmit={(e) => {
          e.preventDefault();
          void form.run(async () => {
            if (!Number.isInteger(numPrice) || numPrice < 1 || numPrice > MAX_INT) {
              failValidation(`Giá bán phải là số nguyên từ 1 đến ${MAX_INT}.`);
            }
            if (
              numSale !== null &&
              (!Number.isInteger(numSale) || numSale < 1 || numSale >= numPrice)
            ) {
              failValidation("Giá sale phải là số nguyên dương và thấp hơn giá gốc.");
            }
            const cleanEta = optionalTrimmed(etaText);
            if ((allowOrder || isPreOrder) && !cleanEta) {
              failValidation("Biến thể Order hoặc Pre-order bắt buộc có thông tin ETA.");
            }
            await adminApi.updateVariant(target.productId, v.id, {
              price: numPrice,
              salePrice: numSale,
              allowOrder,
              isPreOrder,
              isActive,
              etaText: cleanEta,
              etaDate: etaDate.trim() ? etaDate.trim() : null,
            });
            emitToast({ message: copy("erpInvQuickSavedToast"), tone: "celestial" });
            onSaved(target.productId);
            onClose();
          });
        }}
      >
        <p className="ww-muted">
          <strong>{target.productTitle}</strong> · {v.nameVi}
        </p>
        <ErpState error={form.error} />

        <div className="erp-grid">
          <Input
            label={copy("erp214")}
            type="number"
            min={1}
            max={MAX_INT}
            step={1}
            value={price}
            onChange={(e) => setPrice(e.target.value)}
            required
          />
          <Input
            label={copy("erp215")}
            type="number"
            min={1}
            max={MAX_INT}
            step={1}
            value={salePrice}
            onChange={(e) => setSalePrice(e.target.value)}
          />
        </div>
        {discountPct !== null && (
          <p className="ww-muted tabular-nums">
            <StatusBadge tone="gold">
              -{discountPct}% ({numSale!.toLocaleString(locale)}đ)
            </StatusBadge>
          </p>
        )}

        <div className="erp-grid">
          <Input
            label={copy("erp170")}
            maxLength={255}
            value={etaText}
            required={allowOrder || isPreOrder}
            onChange={(e) => setEtaText(e.target.value)}
          />
          <Input
            label={copy("erp218")}
            type="date"
            value={etaDate}
            onChange={(e) => setEtaDate(e.target.value)}
          />
        </div>

        <div className="erp-actions">
          <label className="ww-check">
            <input
              type="checkbox"
              checked={isActive}
              onChange={(e) => setIsActive(e.target.checked)}
            />
            {copy("erp89")}
          </label>
          <label className="ww-check">
            <input
              type="checkbox"
              checked={allowOrder}
              onChange={(e) => setAllowOrder(e.target.checked)}
            />
            {copy("allowIncoming")}
          </label>
          <label className="ww-check">
            <input
              type="checkbox"
              checked={isPreOrder}
              onChange={(e) => setIsPreOrder(e.target.checked)}
            />
            {copy("PRE_ORDER")}
          </label>
        </div>

        <div className="erp-actions">
          <Button type="submit" state={form.busy ? "loading" : "default"}>
            {copy("save")}
          </Button>
          <Button type="button" variant="secondary" disabled={form.busy} onClick={onClose}>
            {copy("close")}
          </Button>
        </div>
      </form>
    </Modal>
  );
}
