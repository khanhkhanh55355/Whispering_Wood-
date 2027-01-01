"use client";
import { useMemo, useState } from "react";
import { ExternalLink, Pencil } from "lucide-react";
import { useLocale } from "@/features/account/AppProviders";
import { useAuthForm } from "@/features/staff/useErp";
import { useAdminResource } from "../useAdmin";
import { adminApi } from "@/lib/api/admin.api";
import { emitToast } from "@/lib/toast";
import { Button } from "@/components/ui/Button";
import { BoneSkeleton } from "@/components/ui/BoneSkeleton";
import { ErpTableFixture } from "@/components/ui/SkeletonFixtures";
import { ErpState, Pager, StatusBadge, stockModeTone } from "@/components/admin/ErpUi";
import { MAX_INT, failValidation, optionalTrimmed, requireTrimmed } from "@/lib/validation";
import type * as C from "@/types/catalog.types";
import type {
  AdminInventoryRow,
  AdminInventorySort,
  AdminInventoryStockFilter,
} from "@/types/admin.types";

interface RowDraft {
  stockQuantity?: string;
  price?: string;
  salePrice?: string;
  etaText?: string;
  allowOrder?: boolean;
  isPreOrder?: boolean;
  isActive?: boolean;
}

export function InventoryMatrixView({
  categories,
  studios,
  onOpenProduct,
}: {
  categories: C.Category[];
  studios: C.Studio[];
  onOpenProduct: (productId: string) => void;
}) {
  const { t: copy, label } = useLocale();
  const form = useAuthForm();
  const [page, setPage] = useState(1);
  const [q, setQ] = useState("");
  const [categoryId, setCategoryId] = useState("");
  const [studioId, setStudioId] = useState("");
  const [stockFilter, setStockFilter] = useState<AdminInventoryStockFilter>("ALL");
  const [sort, setSort] = useState<AdminInventorySort>("sku_asc");
  const [drafts, setDrafts] = useState<Record<string, RowDraft>>({});
  const [stockReason, setStockReason] = useState(() => copy("erpInvReasonRestock"));

  const queryKey = `inv-matrix:${page}:${q}:${categoryId}:${studioId}:${stockFilter}:${sort}`;
  const list = useAdminResource(
    () =>
      adminApi.inventory({
        page,
        limit: 24,
        q: q.trim() || undefined,
        categoryId: categoryId || undefined,
        studioId: studioId || undefined,
        stockFilter: stockFilter === "ALL" ? undefined : stockFilter,
        sort,
      }),
    queryKey,
    true,
    { keepPreviousData: true },
  );

  const rowsById = useMemo(
    () => new Map((list.data?.data ?? []).map((row) => [row.id, row])),
    [list.data],
  );

  const dirtyEntries = useMemo(() => {
    const out: { row: AdminInventoryRow; draft: RowDraft; stockChanged: boolean; metaChanged: boolean }[] = [];
    for (const [id, draft] of Object.entries(drafts)) {
      const row = rowsById.get(id);
      if (!row) continue;
      const nextStock =
        draft.stockQuantity !== undefined ? Number(draft.stockQuantity) : row.stockQuantity;
      const stockChanged = draft.stockQuantity !== undefined && nextStock !== row.stockQuantity;
      const nextPrice = draft.price !== undefined ? Number(draft.price) : row.price;
      const nextSale =
        draft.salePrice !== undefined
          ? draft.salePrice.trim()
            ? Number(draft.salePrice)
            : null
          : row.salePrice;
      const nextEta =
        draft.etaText !== undefined ? optionalTrimmed(draft.etaText) : row.etaText;
      const nextAllowOrder = draft.allowOrder ?? row.allowOrder;
      const nextIsPreOrder = draft.isPreOrder ?? row.isPreOrder;
      const nextIsActive = draft.isActive ?? row.isActive;
      const metaChanged =
        nextPrice !== row.price ||
        nextSale !== row.salePrice ||
        (nextEta ?? null) !== (row.etaText ?? null) ||
        nextAllowOrder !== row.allowOrder ||
        nextIsPreOrder !== row.isPreOrder ||
        nextIsActive !== row.isActive;
      if (stockChanged || metaChanged) {
        out.push({ row, draft, stockChanged, metaChanged });
      }
    }
    return out;
  }, [drafts, rowsById]);

  const anyStockChanged = dirtyEntries.some((entry) => entry.stockChanged);

  const patchDraft = (id: string, patch: RowDraft) => {
    setDrafts((prev) => ({ ...prev, [id]: { ...prev[id], ...patch } }));
  };

  const stepStock = (row: AdminInventoryRow, delta: number) => {
    const currentStr = drafts[row.id]?.stockQuantity ?? String(row.stockQuantity);
    const base = Number.isInteger(Number(currentStr)) ? Number(currentStr) : row.stockQuantity;
    const next = Math.max(0, Math.min(MAX_INT, base + delta));
    patchDraft(row.id, { stockQuantity: String(next) });
  };

  const saveAll = () => {
    if (!dirtyEntries.length) return;
    void form.run(async () => {
      const cleanReason = anyStockChanged
        ? requireTrimmed(stockReason, "Vui lòng nhập lý do điều chỉnh tồn kho.", 1000)
        : "";
      for (const { row, draft, stockChanged, metaChanged } of dirtyEntries) {
        if (stockChanged) {
          const nextStock = Number(draft.stockQuantity);
          if (!Number.isInteger(nextStock) || nextStock < 0 || nextStock > MAX_INT) {
            failValidation(`SKU ${row.sku}: tồn kho phải là số nguyên từ 0 đến ${MAX_INT}.`);
          }
        }
        if (metaChanged) {
          const nextPrice = draft.price !== undefined ? Number(draft.price) : row.price;
          const nextSale =
            draft.salePrice !== undefined
              ? draft.salePrice.trim()
                ? Number(draft.salePrice)
                : null
              : row.salePrice;
          const nextAllowOrder = draft.allowOrder ?? row.allowOrder;
          const nextIsPreOrder = draft.isPreOrder ?? row.isPreOrder;
          const nextEta =
            draft.etaText !== undefined ? optionalTrimmed(draft.etaText) : row.etaText;
          if (!Number.isInteger(nextPrice) || nextPrice < 1 || nextPrice > MAX_INT) {
            failValidation(`SKU ${row.sku}: giá bán không hợp lệ.`);
          }
          if (
            nextSale !== null &&
            (!Number.isInteger(nextSale) || nextSale < 1 || nextSale >= nextPrice)
          ) {
            failValidation(`SKU ${row.sku}: giá sale phải nhỏ hơn giá gốc.`);
          }
          if ((nextAllowOrder || nextIsPreOrder) && !nextEta) {
            failValidation(`SKU ${row.sku}: hàng Order/Pre-order bắt buộc có ETA.`);
          }
        }
      }

      for (const { row, draft, stockChanged, metaChanged } of dirtyEntries) {
        if (stockChanged) {
          const delta = Number(draft.stockQuantity) - row.stockQuantity;
          if (delta !== 0) {
            await adminApi.adjustInventory({
              variantId: row.id,
              delta,
              reason: cleanReason,
            });
          }
        }
        if (metaChanged) {
          const nextPrice = draft.price !== undefined ? Number(draft.price) : row.price;
          const nextSale =
            draft.salePrice !== undefined
              ? draft.salePrice.trim()
                ? Number(draft.salePrice)
                : null
              : row.salePrice;
          const nextEta =
            draft.etaText !== undefined ? optionalTrimmed(draft.etaText) : row.etaText;
          await adminApi.updateVariant(row.product.id, row.id, {
            price: nextPrice,
            salePrice: nextSale,
            etaText: nextEta,
            allowOrder: draft.allowOrder ?? row.allowOrder,
            isPreOrder: draft.isPreOrder ?? row.isPreOrder,
            isActive: draft.isActive ?? row.isActive,
          });
        }
      }

      const savedCount = dirtyEntries.length;
      setDrafts({});
      emitToast({
        message: copy("erpInvMatrixSavedToast").replace("{n}", String(savedCount)),
        tone: "celestial",
      });
      list.retry();
    });
  };

  const counts = list.data?.counts;
  const savedViews: { key: AdminInventoryStockFilter; label: string; count?: number }[] = [
    { key: "ALL", label: copy("erpInvFilterAll"), count: counts?.all },
    { key: "LOW_STOCK", label: copy("erpInvFilterLowOnly"), count: counts?.lowStock },
    { key: "OUT_OF_STOCK", label: copy("erpInvFilterOutOnly"), count: counts?.outOfStock },
    { key: "ORDER", label: label("ORDER"), count: undefined },
    { key: "PRE_ORDER", label: label("PRE_ORDER"), count: undefined },
    { key: "ON_SALE", label: copy("erpInvFilterOnSale"), count: counts?.onSale },
    { key: "WAITLIST", label: copy("erpInvFilterWaitlist"), count: counts?.waitlist },
    { key: "INACTIVE", label: copy("erpInvFilterInactive"), count: counts?.inactive },
  ];

  const reasonPresets = [
    copy("erpInvReasonRestock"),
    copy("erpInvReasonAudit"),
    copy("erpInvReasonDamaged"),
    copy("erpInvReasonReturn"),
  ];

  return (
    <section className="erp-form">
      <div className="erp-saved-views" role="group" aria-label={copy("erp74")}>
        {savedViews.map((view) => (
          <button
            key={view.key}
            type="button"
            className="erp-tab"
            aria-pressed={stockFilter === view.key}
            onClick={() => {
              setStockFilter(view.key);
              setPage(1);
            }}
          >
            <span>{view.label}</span>
            {typeof view.count === "number" && (
              <span className="erp-tab-count tabular-nums">{view.count}</span>
            )}
          </button>
        ))}
      </div>

      <div className="erp-actions erp-filter-bar">
        <label className="erp-filter-search">
          {copy("erp29")}
          <input
            className="ww-input"
            type="search"
            placeholder={copy("erpInvSearchPlaceholder")}
            maxLength={255}
            value={q}
            onChange={(e) => {
              setQ(e.target.value);
              setPage(1);
            }}
          />
        </label>
        <label>
          {copy("erp175")}
          <select
            className="ww-input"
            value={categoryId}
            onChange={(e) => {
              setCategoryId(e.target.value);
              setPage(1);
            }}
          >
            <option value="">{copy("erpInvCategoryAll")}</option>
            {categories.map((c) => (
              <option key={c.id} value={c.id}>
                {label(c.code)}
              </option>
            ))}
          </select>
        </label>
        <label>
          {copy("studio")}
          <select
            className="ww-input"
            value={studioId}
            onChange={(e) => {
              setStudioId(e.target.value);
              setPage(1);
            }}
          >
            <option value="">{copy("erpInvStudioAll")}</option>
            {studios.map((s) => (
              <option key={s.id} value={s.id}>
                {s.slug === "other" ? copy("studioOther") : s.name}
              </option>
            ))}
          </select>
        </label>
        <label>
          {copy("erpInvSortLabel")}
          <select
            className="ww-input"
            value={sort}
            onChange={(e) => {
              setSort(e.target.value as AdminInventorySort);
              setPage(1);
            }}
          >
            <option value="sku_asc">{copy("erpInvSortSkuAsc")}</option>
            <option value="stock_asc">{copy("erpInvSortStockAsc")}</option>
            <option value="stock_desc">{copy("erpInvSortStockDesc")}</option>
            <option value="price_asc">{copy("erpInvSortPriceAsc")}</option>
            <option value="price_desc">{copy("erpInvSortPriceDesc")}</option>
          </select>
        </label>
        <Button variant="secondary" onClick={list.retry}>
          {copy("erp334")}
        </Button>
      </div>

      <ErpState error={form.error} />
      <ErpState error={list.error} retry={list.retry} />

      <div className="ww-soft-refresh" data-fetching={list.fetching ? "true" : undefined}>
        {list.fetching && <span className="ww-refresh-bar" aria-hidden="true" />}
        <div className="ww-soft-refresh-body">
          <BoneSkeleton
            name="erp-inventory-matrix"
            surface="erp"
            loading={list.loading}
            fixture={<ErpTableFixture cols={5} rows={6} />}
          >
            {list.data && (
              <>
                <div className="erp-table-wrap" tabIndex={0} role="region" aria-label={copy("tableScrollHint")}>
                  <p className="erp-table-hint">{copy("tableScrollHint")}</p>
                  <table className="erp-table erp-matrix-table">
                    <thead>
                      <tr>
                        <th>{copy("erpInvMatrixColProduct")}</th>
                        <th>{copy("erpInvMatrixColStock")}</th>
                        <th>{copy("erpInvMatrixColPrice")}</th>
                        <th>{copy("erpInvMatrixColModeEta")}</th>
                        <th>{copy("erp75")}</th>
                      </tr>
                    </thead>
                    <tbody>
                      {list.data.data.map((row) => {
                        const d = drafts[row.id];
                        const isDirty = dirtyEntries.some((item) => item.row.id === row.id);
                        const stockVal = d?.stockQuantity ?? String(row.stockQuantity);
                        const priceVal = d?.price ?? String(row.price);
                        const saleVal = d?.salePrice ?? (row.salePrice !== null ? String(row.salePrice) : "");
                        const etaVal = d?.etaText ?? (row.etaText ?? "");
                        const allowOrderVal = d?.allowOrder ?? row.allowOrder;
                        const isPreOrderVal = d?.isPreOrder ?? row.isPreOrder;
                        const isActiveVal = d?.isActive ?? row.isActive;
                        const isLow = row.stockQuantity > 0 && row.stockQuantity <= row.lowStockThreshold;
                        return (
                          <tr key={row.id} data-dirty={isDirty ? "true" : undefined}>
                            <td>
                              <div className="erp-prod-cell">
                                <div className="erp-prod-thumb" data-theme="dark">
                                  {row.product.coverUrl ? (
                                    // eslint-disable-next-line @next/next/no-img-element
                                    <img src={row.product.coverUrl} alt="" loading="lazy" />
                                  ) : (
                                    <span className="erp-prod-thumb-fallback" aria-hidden="true">✦</span>
                                  )}
                                </div>
                                <div className="erp-prod-meta">
                                  <strong className="tabular-nums">{row.sku}</strong>
                                  <span>{row.product.titleVi} · {row.nameVi}</span>
                                  <div className="erp-chip-inline">
                                    <StatusBadge tone={stockModeTone(row.stockMode)}>
                                      {label(row.stockMode)}
                                    </StatusBadge>
                                    {row.waitingRestockQty > 0 && (
                                      <StatusBadge tone="rose">
                                        {copy("erpInvWaitlistCount").replace("{n}", String(row.waitingRestockQty))}
                                      </StatusBadge>
                                    )}
                                    {isLow && (
                                      <StatusBadge tone="gold">{copy("erpInvLowStockAlert")}</StatusBadge>
                                    )}
                                  </div>
                                </div>
                              </div>
                            </td>
                            <td>
                              <div className="erp-matrix-stock">
                                <button
                                  type="button"
                                  className="erp-mini-step"
                                  aria-label="-1"
                                  onClick={() => stepStock(row, -1)}
                                >
                                  −
                                </button>
                                <input
                                  className="ww-input erp-matrix-input tabular-nums"
                                  type="number"
                                  min={0}
                                  max={MAX_INT}
                                  step={1}
                                  aria-label={`${row.sku} ${copy("erp169")}`}
                                  value={stockVal}
                                  onChange={(e) => patchDraft(row.id, { stockQuantity: e.target.value })}
                                />
                                <button
                                  type="button"
                                  className="erp-mini-step"
                                  aria-label="+1"
                                  onClick={() => stepStock(row, 1)}
                                >
                                  +
                                </button>
                                <button
                                  type="button"
                                  className="erp-mini-step"
                                  aria-label="+5"
                                  onClick={() => stepStock(row, 5)}
                                >
                                  +5
                                </button>
                              </div>
                            </td>
                            <td>
                              <div className="erp-matrix-pair">
                                <input
                                  className="ww-input erp-matrix-input tabular-nums"
                                  type="number"
                                  min={1}
                                  max={MAX_INT}
                                  step={1}
                                  aria-label={`${row.sku} ${copy("erp214")}`}
                                  value={priceVal}
                                  onChange={(e) => patchDraft(row.id, { price: e.target.value })}
                                />
                                <input
                                  className="ww-input erp-matrix-input tabular-nums"
                                  type="number"
                                  min={1}
                                  max={MAX_INT}
                                  step={1}
                                  placeholder={copy("erp215")}
                                  aria-label={`${row.sku} ${copy("erp215")}`}
                                  value={saleVal}
                                  onChange={(e) => patchDraft(row.id, { salePrice: e.target.value })}
                                />
                              </div>
                            </td>
                            <td>
                              <div className="erp-matrix-eta">
                                <input
                                  className="ww-input erp-matrix-input"
                                  maxLength={255}
                                  placeholder={copy("erp170")}
                                  aria-label={`${row.sku} ${copy("erp170")}`}
                                  value={etaVal}
                                  onChange={(e) => patchDraft(row.id, { etaText: e.target.value })}
                                />
                                <div className="erp-matrix-flags">
                                  <label>
                                    <input
                                      type="checkbox"
                                      checked={isActiveVal}
                                      onChange={(e) => patchDraft(row.id, { isActive: e.target.checked })}
                                    />{" "}
                                    {copy("erp89")}
                                  </label>
                                  <label>
                                    <input
                                      type="checkbox"
                                      checked={allowOrderVal}
                                      onChange={(e) => patchDraft(row.id, { allowOrder: e.target.checked })}
                                    />{" "}
                                    {label("ORDER")}
                                  </label>
                                  <label>
                                    <input
                                      type="checkbox"
                                      checked={isPreOrderVal}
                                      onChange={(e) => patchDraft(row.id, { isPreOrder: e.target.checked })}
                                    />{" "}
                                    {label("PRE_ORDER")}
                                  </label>
                                </div>
                              </div>
                            </td>
                            <td>
                              <div className="erp-actions">
                                <Button
                                  type="button"
                                  variant="secondary"
                                  title={copy("erpInvMatrixOpenProduct")}
                                  onClick={() => onOpenProduct(row.product.id)}
                                >
                                  <Pencil size={13} aria-hidden="true" />
                                </Button>
                                {row.product.isPublished && (
                                  <a
                                    className="ww-button erp-icon-link"
                                    data-variant="secondary"
                                    href={`/san-pham/${row.product.slug}`}
                                    target="_blank"
                                    rel="noreferrer"
                                    title={copy("erpInvViewShop")}
                                    aria-label={copy("erpInvViewShop")}
                                  >
                                    <ExternalLink size={13} aria-hidden="true" />
                                  </a>
                                )}
                              </div>
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                  {!list.data.data.length && <p className="erp-panel">{copy("erp171")}</p>}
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

      {dirtyEntries.length > 0 && (
        <div className="erp-panel erp-matrix-sticky-bar" role="region" aria-live="polite">
          <div className="erp-matrix-sticky-head">
            <strong className="tabular-nums">
              {copy("erpInvMatrixDirtyBar").replace("{n}", String(dirtyEntries.length))}
            </strong>
            <div className="erp-actions">
              <Button
                type="button"
                state={form.busy ? "loading" : "default"}
                onClick={saveAll}
              >
                {copy("erpInvMatrixSaveAll")}
              </Button>
              <Button
                type="button"
                variant="secondary"
                disabled={form.busy}
                onClick={() => setDrafts({})}
              >
                {copy("erpInvMatrixDiscard")}
              </Button>
            </div>
          </div>
          {anyStockChanged && (
            <div className="erp-matrix-sticky-reason">
              <div className="erp-chip-row">
                {reasonPresets.map((preset) => (
                  <button
                    key={preset}
                    type="button"
                    className="erp-chip-btn"
                    data-active={stockReason === preset ? "true" : undefined}
                    onClick={() => setStockReason(preset)}
                  >
                    {preset}
                  </button>
                ))}
              </div>
              <input
                className="ww-input"
                maxLength={1000}
                aria-label={copy("erpInvMatrixReasonLabel")}
                placeholder={copy("erpInvMatrixReasonLabel")}
                value={stockReason}
                onChange={(e) => setStockReason(e.target.value)}
              />
            </div>
          )}
        </div>
      )}
    </section>
  );
}
