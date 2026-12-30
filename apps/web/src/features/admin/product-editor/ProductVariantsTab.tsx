"use client";
import { Button } from "@/components/ui/Button";
import { StatusBadge, stockModeTone } from "@/components/admin/ErpUi";
import type * as C from "@/types/catalog.types";
import type { ProductEditorContext } from "./useProductEditor";
import { VariantForm } from "./VariantForm";
export function ProductVariantsTab({ copy, label, uiLocale, current, setVariantDirty, variant, setVariant, refresh }: Pick<
  ProductEditorContext,
  | "id"
  | "saved"
  | "copy"
  | "label"
  | "uiLocale"
  | "form"
  | "current"
  | "setVariantDirty"
  | "variant"
  | "setVariant"
  | "refresh"
> & { current: C.Product }) {
  return (
    <div className="erp-form">
      <div className="erp-alert-head">
        <h3 className="text-xl">{copy("erp186")}</h3>
        <Button
          type="button"
          variant="secondary"
          onClick={() => {
            setVariant("new");
            setVariantDirty(false);
          }}
        >
          {copy("erp188")}
        </Button>
      </div>
      <div className="erp-table-wrap">
        <table className="erp-table">
          <thead>
            <tr>
              <th>{copy("erp54")}</th>
              <th>{copy("erp126")}</th>
              <th>{copy("erp169")}</th>
              <th>{copy("erp214")}</th>
              <th>{copy("erp74")}</th>
              <th>{copy("erp75")}</th>
            </tr>
          </thead>
          <tbody>
            {current.variants.map((v) => (
              <tr key={v.id}>
                <td>{v.sku}</td>
                <td>
                  {v.nameVi}
                  {v.nameEn && (
                    <>
                      <br />
                      <small className="ww-muted">{v.nameEn}</small>
                    </>
                  )}
                </td>
                <td>
                  <StatusBadge
                    tone={
                      v.stockQuantity <= 0
                        ? "error"
                        : v.stockQuantity <= v.lowStockThreshold
                          ? "rose"
                          : "celestial"
                    }
                  >
                    {v.stockQuantity} (≤ {v.lowStockThreshold})
                  </StatusBadge>
                </td>
                <td className="erp-money">
                  {v.price.toLocaleString(uiLocale)}đ
                  {v.salePrice !== null && (
                    <>
                      <br />
                      <small className="ww-muted">{v.salePrice.toLocaleString(uiLocale)}đ</small>
                    </>
                  )}
                </td>
                <td>
                  <div className="erp-status-stack">
                    <StatusBadge tone={v.isActive ? "celestial" : "rose"}>
                      {v.isActive ? copy("erp89") : copy("erp239")}
                    </StatusBadge>
                    <StatusBadge tone={stockModeTone(v.stockMode)}>
                      {label(v.stockMode)}
                    </StatusBadge>
                  </div>
                </td>
                <td>
                  <Button
                    type="button"
                    variant="secondary"
                    onClick={() => {
                      setVariant(v);
                      setVariantDirty(false);
                    }}
                  >
                    {copy("erp187")}
                  </Button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
        {!current.variants.length && <p className="erp-panel">{copy("erp171")}</p>}
      </div>
      {variant && (
        <VariantForm
          key={typeof variant === "string" ? "new" : variant.id}
          productId={current.id}
          productSlug={current.slug}
          existingSkus={current.variants.map((item) => item.sku)}
          variant={variant}
          onDirtyChange={setVariantDirty}
          onCancel={() => {
            setVariant(null);
            setVariantDirty(false);
          }}
          saved={() => {
            setVariant(null);
            setVariantDirty(false);
            void refresh();
          }}
        />
      )}
    </div>
  );
}
