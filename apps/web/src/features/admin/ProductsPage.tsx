"use client";
import dynamic from "next/dynamic";
import { Fragment, useEffect, useMemo, useRef, useState, type MouseEvent } from "react";
import {
  Check,
  ChevronDown,
  ChevronRight,
  Copy,
  ExternalLink,
  Layers,
  LayoutGrid,
  Link2,
  Pencil,
  SlidersHorizontal,
} from "lucide-react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useAccount, useLocale } from "@/features/account/AppProviders";
import { useResource, useAuthForm } from "@/features/staff/useErp";
import { adminApi } from "@/lib/api/admin.api";
import { staffApi } from "@/lib/api/staff.api";
import { Button } from "@/components/ui/Button";
import { BoneSkeleton } from "@/components/ui/BoneSkeleton";
import { ErpTableFixture } from "@/components/ui/SkeletonFixtures";
import {
  ErpHeading,
  ErpState,
  ErpTabs,
  Pager,
  StatusBadge,
  stockModeTone,
  saveFile,
} from "@/components/admin/ErpUi";
import { useAdminResource } from "./useAdmin";
import { copyToClipboard, emitToast } from "@/lib/toast";
import { getPublishReadiness } from "./product-editor/productEditor.helpers";
import { dedupeMetaParts } from "@/features/catalog/luxuryHelpers";
import { StudiosPanel, allStudios } from "./StudiosPanel";
import { TagsPanel, allTags } from "./TagsPanel";
import { ReviewsPanel } from "./ReviewsPanel";
import {
  QuickPriceEtaModal,
  QuickStockModal,
  type QuickVariantTarget,
} from "./products/QuickVariantPopovers";
import { ProductsBulkBar } from "./products/ProductsBulkBar";
import type * as C from "@/types/catalog.types";
import type {
  AdminProductSort,
  AdminProductStatusFilter,
  AdminProductStockFilter,
} from "@/types/admin.types";

const InventoryExcelModal = dynamic(
  () => import("@/components/admin/InventoryExcelModal").then((m) => m.InventoryExcelModal),
  { ssr: false, loading: () => <ErpState loading /> },
);
const ComboEditor = dynamic(
  () => import("./ComboEditor").then((m) => m.ComboEditor),
  { ssr: false, loading: () => <ErpState loading /> },
);
const ProductEditor = dynamic(
  () => import("./ProductEditor").then((m) => m.ProductEditor),
  { ssr: false, loading: () => <ErpState loading /> },
);
const InventoryMatrixView = dynamic(
  () => import("./products/InventoryMatrixView").then((m) => m.InventoryMatrixView),
  { ssr: false, loading: () => <ErpState loading /> },
);

type ProductsPageTab = "products" | "combos" | "studios" | "tags" | "reviews";
type CatalogViewMode = "catalog" | "matrix";
type SavedViewKey =
  | "all"
  | "published"
  | "draft"
  | "low_out"
  | "order_pre"
  | "on_sale"
  | "collector";

const PAGE_TABS: ProductsPageTab[] = ["products", "combos", "studios", "tags", "reviews"];
const VALID_STATUS_FILTERS: readonly AdminProductStatusFilter[] = ["ALL", "PUBLISHED", "DRAFT"];
const VALID_STOCK_FILTERS: readonly AdminProductStockFilter[] = [
  "ALL",
  "IN_STOCK",
  "LOW_STOCK",
  "OUT_OF_STOCK",
  "ORDER_OR_PREORDER",
  "ON_SALE",
  "COLLECTOR",
];
const VALID_SORTS: readonly AdminProductSort[] = ["newest", "updated", "stock_asc", "title_asc"];
const STAFF_STOCK_MODES: readonly C.StockMode[] = ["IN_STOCK", "ORDER", "PRE_ORDER", "OUT_OF_STOCK"];

function coverOf(product: C.Product): string | null {
  const media = product.media ?? [];
  const cover = media.find((m) => m.role === "COVER" && m.mediaType === "IMAGE");
  if (cover) return cover.url;
  const firstImg = media.find((m) => m.mediaType === "IMAGE");
  return firstImg?.url ?? null;
}

export function ProductsPage() {
  const { t: copy, locale, label } = useLocale();
  const { user } = useAccount();
  const params = useSearchParams();
  const router = useRouter();
  const path = usePathname();
  const admin = user?.role === "ADMIN";
  const searchRef = useRef<HTMLInputElement>(null);

  const tabParam = params.get("tab");
  const activeTab: ProductsPageTab =
    tabParam && PAGE_TABS.includes(tabParam as ProductsPageTab)
      ? (tabParam as ProductsPageTab)
      : "products";

  const viewParam: CatalogViewMode = params.get("view") === "matrix" ? "matrix" : "catalog";
  const editParam = params.get("edit");
  const initialQ = params.get("q") ?? "";

  const updateUrlParams = (patch: Record<string, string | null>) => {
    const next = new URLSearchParams(params.toString());
    for (const [k, v] of Object.entries(patch)) {
      if (!v) next.delete(k);
      else next.set(k, v);
    }
    const qs = next.toString();
    router.replace(qs ? `${path}?${qs}` : path, { scroll: false });
  };

  const selectTab = (nextTab: ProductsPageTab) => {
    updateUrlParams({ tab: nextTab === "products" ? null : nextTab });
  };

  const [page, setPage] = useState(1);
  const [q, setQ] = useState(initialQ);
  const [categoryId, setCategoryId] = useState(() => params.get("categoryId") ?? "");
  const [studioId, setStudioId] = useState(() => params.get("studioId") ?? "");
  const [statusFilter, setStatusFilter] = useState<AdminProductStatusFilter>(() => {
    const raw = params.get("status");
    return raw && VALID_STATUS_FILTERS.includes(raw as AdminProductStatusFilter)
      ? (raw as AdminProductStatusFilter)
      : "ALL";
  });
  const [stockFilter, setStockFilter] = useState<AdminProductStockFilter>(() => {
    const raw = params.get("stockFilter");
    return raw && VALID_STOCK_FILTERS.includes(raw as AdminProductStockFilter)
      ? (raw as AdminProductStockFilter)
      : "ALL";
  });
  const [sort, setSort] = useState<AdminProductSort>(() => {
    const raw = params.get("sort");
    return raw && VALID_SORTS.includes(raw as AdminProductSort)
      ? (raw as AdminProductSort)
      : "newest";
  });
  const [staffStockMode, setStaffStockMode] = useState<C.StockMode | "">("");
  const [copiedKey, setCopiedKey] = useState<string | null>(null);

  useEffect(() => {
    const nextQ = params.get("q") ?? "";
    const nextStock = params.get("stockFilter");
    const nextStatus = params.get("status");
    if (nextQ !== q && params.has("q")) setQ(nextQ);
    if (nextStock && VALID_STOCK_FILTERS.includes(nextStock as AdminProductStockFilter)) {
      setStockFilter(nextStock as AdminProductStockFilter);
    }
    if (nextStatus && VALID_STATUS_FILTERS.includes(nextStatus as AdminProductStatusFilter)) {
      setStatusFilter(nextStatus as AdminProductStatusFilter);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [params]);

  const [excel, setExcel] = useState(false);
  const [selected, setSelected] = useState<string | null>(editParam);
  const [publishingId, setPublishingId] = useState<string | null>(null);
  const [duplicatingId, setDuplicatingId] = useState<string | null>(null);
  const [highlightedProductId, setHighlightedProductId] = useState<string | null>(null);
  const [expandedIds, setExpandedIds] = useState<Set<string>>(() => new Set());
  const [checkedIds, setCheckedIds] = useState<Set<string>>(() => new Set());
  const [quickStockTarget, setQuickStockTarget] = useState<QuickVariantTarget | null>(null);
  const [quickPriceTarget, setQuickPriceTarget] = useState<QuickVariantTarget | null>(null);

  useEffect(() => {
    if (editParam) setSelected(editParam);
  }, [editParam]);

  useEffect(() => {
    if (!admin || activeTab !== "products" || viewParam !== "catalog") return;
    const onKeyDown = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement | null)?.tagName;
      if (tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT" || selected || excel) return;
      if (e.key === "/" && !e.ctrlKey && !e.metaKey && !e.altKey) {
        e.preventDefault();
        searchRef.current?.focus();
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [admin, activeTab, viewParam, selected, excel]);

  const openEditor = (productId: string) => {
    setSelected(productId);
  };

  const closeEditor = () => {
    setSelected(null);
    if (editParam) updateUrlParams({ edit: null });
  };

  const flashProductRow = (productId: string) => {
    setHighlightedProductId(productId);
    window.setTimeout(
      () => setHighlightedProductId((prev) => (prev === productId ? null : prev)),
      1500,
    );
  };

  const form = useAuthForm();

  const categoriesRes = useAdminResource(
    () => adminApi.list("categories", { limit: 100 }),
    "products-page-categories",
    admin && activeTab === "products",
  );
  const studiosRes = useResource(
    allStudios,
    "products-page-studios",
    admin && activeTab === "products",
  );
  const tagsRes = useResource(
    allTags,
    "products-page-tags",
    admin && activeTab === "products" && viewParam === "catalog",
  );

  const products = useAdminResource(
    () =>
      adminApi.products({
        page,
        limit: 24,
        q: q.trim() || undefined,
        categoryId: categoryId || undefined,
        studioId: studioId || undefined,
        status: statusFilter === "ALL" ? undefined : statusFilter,
        stockFilter: stockFilter === "ALL" ? undefined : stockFilter,
        sort,
      }),
    `products:${page}:${q}:${categoryId}:${studioId}:${statusFilter}:${stockFilter}:${sort}`,
    admin && activeTab === "products" && viewParam === "catalog",
    { keepPreviousData: true },
  );

  const inventory = useResource(
    () =>
      staffApi.inventory({
        page,
        q: q.trim() || undefined,
        stockMode: staffStockMode || undefined,
      }),
    `inventory:${user?.id}:${page}:${q.trim()}:${staffStockMode}`,
    user?.role === "STAFF",
    { keepPreviousData: true },
  );

  const handleCopyQuick = (key: string, text: string) => {
    void copyToClipboard(text).then(() => {
      setCopiedKey(key);
      emitToast({ message: `${copy("erpCopied")}: ${text}`, tone: "celestial", durationMs: 2000 });
      window.setTimeout(() => setCopiedKey((prev) => (prev === key ? null : prev)), 1600);
    });
  };

  const reload = () => {
    if (admin && activeTab === "products" && viewParam === "catalog") products.retry();
    if (user?.role === "STAFF") inventory.retry();
  };

  const togglePublish = (product: C.Product) => {
    const nextPublished = !product.isPublished;
    setPublishingId(product.id);
    void form
      .run(async () => {
        await adminApi.updateProduct(product.id, { isPublished: nextPublished });
        emitToast({
          message: copy(nextPublished ? "erpProdPublishedToast" : "erpProdUnpublishedToast"),
          tone: "celestial",
        });
        reload();
        flashProductRow(product.id);
      })
      .finally(() => {
        setPublishingId((prev) => (prev === product.id ? null : prev));
      });
  };

  const duplicateOne = (product: C.Product) => {
    setDuplicatingId(product.id);
    void form
      .run(async () => {
        const created = (await adminApi.duplicateProduct(product.id)).data;
        emitToast({ message: copy("erpInvDuplicatedToast"), tone: "celestial" });
        reload();
        openEditor(created.id);
      })
      .finally(() => {
        setDuplicatingId((prev) => (prev === product.id ? null : prev));
      });
  };

  const activeSavedView: SavedViewKey = useMemo(() => {
    if (stockFilter === "LOW_STOCK") return "low_out";
    if (stockFilter === "ORDER_OR_PREORDER") return "order_pre";
    if (stockFilter === "ON_SALE") return "on_sale";
    if (stockFilter === "COLLECTOR") return "collector";
    if (statusFilter === "PUBLISHED") return "published";
    if (statusFilter === "DRAFT") return "draft";
    return "all";
  }, [statusFilter, stockFilter]);

  const applySavedView = (key: SavedViewKey) => {
    setPage(1);
    setCheckedIds(new Set());
    let nextStatus: AdminProductStatusFilter = "ALL";
    let nextStock: AdminProductStockFilter = "ALL";
    if (key === "published") nextStatus = "PUBLISHED";
    else if (key === "draft") nextStatus = "DRAFT";
    else if (key === "low_out") nextStock = "LOW_STOCK";
    else if (key === "order_pre") nextStock = "ORDER_OR_PREORDER";
    else if (key === "on_sale") nextStock = "ON_SALE";
    else if (key === "collector") nextStock = "COLLECTOR";
    setStatusFilter(nextStatus);
    setStockFilter(nextStock);
    updateUrlParams({
      status: nextStatus === "ALL" ? null : nextStatus,
      stockFilter: nextStock === "ALL" ? null : nextStock,
    });
  };

  const counts = products.data?.counts;
  const savedViews: { key: SavedViewKey; label: string; count?: number }[] = [
    { key: "all", label: copy("erpInvFilterAll"), count: counts?.all },
    { key: "published", label: copy("erpInvFilterPublished"), count: counts?.published },
    { key: "draft", label: copy("erpInvFilterDraft"), count: counts?.draft },
    { key: "low_out", label: copy("erpInvFilterLowOut"), count: counts?.lowOrOutOfStock },
    { key: "order_pre", label: copy("erpInvFilterOrderPre"), count: counts?.orderOrPreOrder },
    { key: "on_sale", label: copy("erpInvFilterOnSale"), count: counts?.onSale },
    { key: "collector", label: copy("erpInvFilterCollector"), count: counts?.collector },
  ];

  const rows = products.data?.data ?? [];
  const allVisibleChecked = rows.length > 0 && rows.every((p) => checkedIds.has(p.id));
  const allExpanded = rows.length > 0 && rows.every((p) => expandedIds.has(p.id));
  const hasActiveFilter = Boolean(
    q.trim() ||
      categoryId ||
      studioId ||
      statusFilter !== "ALL" ||
      stockFilter !== "ALL" ||
      sort !== "newest",
  );

  const toggleExpandAll = () => {
    if (allExpanded) setExpandedIds(new Set());
    else setExpandedIds(new Set(rows.map((p) => p.id)));
  };

  const toggleCheckAll = () => {
    if (allVisibleChecked) {
      setCheckedIds((prev) => {
        const next = new Set(prev);
        for (const p of rows) next.delete(p.id);
        return next;
      });
    } else {
      setCheckedIds((prev) => {
        const next = new Set(prev);
        for (const p of rows) next.add(p.id);
        return next;
      });
    }
  };

  return (
    <>
      <ErpHeading title={admin ? copy("erp154") : copy("erp155")} />
      <ErpState error={form.error} />
      {admin ? (
        <>
          <ErpTabs
            label={copy("erpTabAria")}
            active={activeTab}
            onSelect={selectTab}
            tabs={[
              { key: "products", label: copy("erpProductsTabCatalog") },
              { key: "combos", label: copy("erpProductsTabCombos") },
              { key: "studios", label: copy("studio") },
              { key: "tags", label: copy("erpProdTabTags") },
              { key: "reviews", label: copy("erpProductsTabReviews") },
            ]}
          />
          {activeTab === "products" ? (
            <section className="erp-form">
              <div className="erp-heading">
                <div className="erp-actions">
                  <h2 className="text-2xl">{copy("erp159")}</h2>
                  <div className="erp-segmented" role="group" aria-label={copy("erp159")}>
                    <button
                      type="button"
                      className="erp-segmented-btn"
                      aria-pressed={viewParam === "catalog"}
                      onClick={() => updateUrlParams({ view: null })}
                    >
                      <LayoutGrid size={14} aria-hidden="true" />
                      <span>{copy("erpInvViewCatalog")}</span>
                    </button>
                    <button
                      type="button"
                      className="erp-segmented-btn"
                      aria-pressed={viewParam === "matrix"}
                      onClick={() => updateUrlParams({ view: "matrix" })}
                    >
                      <Layers size={14} aria-hidden="true" />
                      <span>{copy("erpInvViewMatrix")}</span>
                    </button>
                  </div>
                </div>
                <div className="erp-actions">
                  <Button onClick={() => openEditor("new")}>{copy("erp156")}</Button>
                  <Button variant="secondary" onClick={() => setExcel(true)}>
                    {copy("erp157")}
                  </Button>
                  <details className="erp-export-menu">
                    <summary className="ww-button erp-export-trigger" data-variant="secondary">
                      {copy("erp158")} ▾
                    </summary>
                    <div className="erp-export-popover">
                      {(["xlsx", "csv"] as const).map((format) => (
                        <Button
                          key={format}
                          variant="secondary"
                          state={form.busy ? "loading" : "default"}
                          onClick={(event) => {
                            event.currentTarget.closest("details")?.removeAttribute("open");
                            void form.run(async () => {
                              saveFile(
                                await adminApi.exportInventory(format),
                                `inventory.${format}`,
                              );
                              emitToast({ message: copy("erpToastExported"), tone: "celestial" });
                            });
                          }}
                        >
                          {copy("erp158")} {format.toUpperCase()}
                        </Button>
                      ))}
                      <Button
                        variant="secondary"
                        state={form.busy ? "loading" : "default"}
                        onClick={(event) => {
                          event.currentTarget.closest("details")?.removeAttribute("open");
                          void form.run(async () => {
                            saveFile(
                              await adminApi.exportInventory("xlsx", { template: true }),
                              "inventory-template.xlsx",
                            );
                            emitToast({ message: copy("erpToastExported"), tone: "celestial" });
                          });
                        }}
                      >
                        {copy("erpInvExcelDownloadTplXlsx")}
                      </Button>
                    </div>
                  </details>
                </div>
              </div>

              {viewParam === "matrix" ? (
                <InventoryMatrixView
                  categories={categoriesRes.data?.data ?? []}
                  studios={studiosRes.data ?? []}
                  onOpenProduct={(productId) => openEditor(productId)}
                />
              ) : (
                <>
                  <div className="erp-saved-views" role="group" aria-label={copy("erp74")}>
                    {savedViews.map((view) => (
                      <button
                        key={view.key}
                        type="button"
                        className="erp-tab"
                        aria-pressed={activeSavedView === view.key}
                        onClick={() => applySavedView(view.key)}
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
                        ref={searchRef}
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
                        {(categoriesRes.data?.data ?? []).map((c) => (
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
                        {(studiosRes.data ?? []).map((s) => (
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
                          setSort(e.target.value as AdminProductSort);
                          setPage(1);
                        }}
                      >
                        <option value="newest">{copy("erpInvSortNewest")}</option>
                        <option value="updated">{copy("erpInvSortUpdated")}</option>
                        <option value="stock_asc">{copy("erpInvSortStockAsc")}</option>
                        <option value="title_asc">{copy("erpInvSortTitleAsc")}</option>
                      </select>
                    </label>
                    <Button type="button" variant="secondary" onClick={toggleExpandAll}>
                      <SlidersHorizontal size={14} aria-hidden="true" />
                      <span>{allExpanded ? copy("erpInvCollapseAll") : copy("erpInvExpandAll")}</span>
                    </Button>
                    {hasActiveFilter && (
                      <Button
                        type="button"
                        variant="secondary"
                        onClick={() => {
                          setQ("");
                          setCategoryId("");
                          setStudioId("");
                          setStatusFilter("ALL");
                          setStockFilter("ALL");
                          setSort("newest");
                          setPage(1);
                          updateUrlParams({
                            q: null,
                            categoryId: null,
                            studioId: null,
                            status: null,
                            stockFilter: null,
                            sort: null,
                          });
                        }}
                      >
                        {copy("erpInvClearFilters")}
                      </Button>
                    )}
                  </div>

                  <ProductsBulkBar
                    selectedIds={checkedIds}
                    tags={tagsRes.data ?? []}
                    studios={studiosRes.data ?? []}
                    onClear={() => setCheckedIds(new Set())}
                    onCompleted={reload}
                  />

                  <ErpState error={products.error} retry={products.retry} />
                  <div className="ww-soft-refresh" data-fetching={products.fetching ? "true" : undefined}>
                    {products.fetching && <span className="ww-refresh-bar" aria-hidden="true" />}
                    <div className="ww-soft-refresh-body">
                      <BoneSkeleton
                        name="erp-products-table"
                        surface="erp"
                        loading={products.loading}
                        fixture={<ErpTableFixture cols={5} rows={5} />}
                      >
                        {products.data && (
                          <>
                            <div className="erp-table-wrap" tabIndex={0} role="region" aria-label={copy("tableScrollHint")}>
                              <p className="erp-table-hint">{copy("tableScrollHint")}</p>
                              <table className="erp-table erp-products-table">
                                <thead>
                                  <tr>
                                    <th className="erp-col-check">
                                      <input
                                        type="checkbox"
                                        aria-label={copy("erpInvSelectAll")}
                                        checked={allVisibleChecked}
                                        onChange={toggleCheckAll}
                                      />
                                    </th>
                                    <th>{copy("erp159")}</th>
                                    <th>{copy("erp74")}</th>
                                    <th>{copy("erp160")}</th>
                                    <th>{copy("erp75")}</th>
                                  </tr>
                                </thead>
                                <tbody>
                                  {rows.map((p) => {
                                    const readiness = getPublishReadiness(p);
                                    const missing: string[] = [];
                                    if (!readiness.hasVariant) missing.push(copy("erpProdMissingVariant"));
                                    if (!readiness.hasMedia) missing.push(copy("erpProdMissingMedia"));
                                    const missingHint = `${copy("erpProdMissingPrefix")} ${missing.join(", ")}`;
                                    const variants = p.variants ?? [];
                                    const activeVariants = variants.filter((v) => v.isActive);
                                    const totalStock = activeVariants.reduce((sum, v) => sum + v.stockQuantity, 0);
                                    const minPrice = activeVariants.length
                                      ? Math.min(...activeVariants.map((v) => v.effectivePrice ?? v.price))
                                      : null;
                                    const maxPrice = activeVariants.length
                                      ? Math.max(...activeVariants.map((v) => v.effectivePrice ?? v.price))
                                      : null;
                                    const hasLowStock = activeVariants.some(
                                      (v) =>
                                        !v.isPreOrder &&
                                        !v.allowOrder &&
                                        v.stockQuantity > 0 &&
                                        v.stockQuantity <= v.lowStockThreshold,
                                    );
                                    const hasOutOfStock = activeVariants.some(
                                      (v) =>
                                        !v.isPreOrder && !v.allowOrder && v.stockQuantity <= 0,
                                    );
                                    const hasSale = activeVariants.some((v) => v.isOnSale);
                                    const isExpanded = expandedIds.has(p.id);
                                    const thumb = coverOf(p);
                                    const singleVariant = variants.length === 1 ? variants[0] : null;
                                    const studioName =
                                      p.studio && p.studio.slug !== "other" ? p.studio.name : null;

                                    return (
                                      <Fragment key={p.id}>
                                        <tr
                                          data-clickable="true"
                                          data-highlighted={highlightedProductId === p.id ? "true" : undefined}
                                          data-expanded={isExpanded ? "true" : undefined}
                                          onClick={(event: MouseEvent<HTMLTableRowElement>) => {
                                            if (
                                              event.target instanceof Element &&
                                              event.target.closest("a, button, input, select, textarea, label, [role='button']")
                                            ) {
                                              return;
                                            }
                                            if (window.getSelection()?.toString()) return;
                                            openEditor(p.id);
                                          }}
                                        >
                                          <td className="erp-col-check">
                                            <input
                                              type="checkbox"
                                              aria-label={`${copy("erpInvSelectRow")}: ${p.titleVi}`}
                                              checked={checkedIds.has(p.id)}
                                              onChange={(e) =>
                                                setCheckedIds((prev) => {
                                                  const next = new Set(prev);
                                                  if (e.target.checked) next.add(p.id);
                                                  else next.delete(p.id);
                                                  return next;
                                                })
                                              }
                                            />
                                          </td>
                                          <td>
                                            <div className="erp-prod-cell">
                                              <button
                                                type="button"
                                                className="erp-expand-btn"
                                                aria-expanded={isExpanded}
                                                aria-label={copy("erpInvToggleVariants")}
                                                onClick={() =>
                                                  setExpandedIds((prev) => {
                                                    const next = new Set(prev);
                                                    if (next.has(p.id)) next.delete(p.id);
                                                    else next.add(p.id);
                                                    return next;
                                                  })
                                                }
                                              >
                                                {isExpanded ? (
                                                  <ChevronDown size={15} aria-hidden="true" />
                                                ) : (
                                                  <ChevronRight size={15} aria-hidden="true" />
                                                )}
                                              </button>
                                              <div className="erp-prod-thumb" data-theme="dark">
                                                {thumb ? (
                                                  // eslint-disable-next-line @next/next/no-img-element
                                                  <img src={thumb} alt="" loading="lazy" />
                                                ) : (
                                                  <span className="erp-prod-thumb-fallback" aria-hidden="true">✦</span>
                                                )}
                                              </div>
                                              <div className="erp-prod-meta">
                                                <span className="erp-row-code">
                                                  <strong>{p.titleVi}</strong>
                                                  <ChevronRight size={14} className="erp-row-affordance" aria-hidden="true" />
                                                </span>
                                                {dedupeMetaParts([p.titleEn], p.titleVi).length > 0 && (
                                                  <small className="ww-muted">{p.titleEn}</small>
                                                )}
                                                <div className="erp-chip-inline">
                                                  {p.category?.code && (
                                                    <span className="erp-meta-pill">{label(p.category.code)}</span>
                                                  )}
                                                  {studioName && (
                                                    <span className="erp-meta-pill">{studioName}</span>
                                                  )}
                                                  {p.isCollectorHighlight && (
                                                    <StatusBadge tone="gold">
                                                      {p.collectorBadge === "OUT_OF_PRINT"
                                                        ? copy("collectorOutOfPrint")
                                                        : copy("collectorLimited")}
                                                    </StatusBadge>
                                                  )}
                                                </div>
                                              </div>
                                            </div>
                                          </td>
                                          <td>
                                            <div className="erp-product-status-cell">
                                              <StatusBadge tone={p.isPublished ? "celestial" : "gold"}>
                                                {p.isPublished ? copy("erp161") : copy("erp162")}
                                              </StatusBadge>
                                              {!p.isPublished && (
                                                <small className="ww-muted">
                                                  {readiness.ready ? copy("erpProdReadyToPublish") : missingHint}
                                                </small>
                                              )}
                                            </div>
                                          </td>
                                          <td>
                                            {variants.length === 0 ? (
                                              <small className="ww-muted">{copy("erpInvNoVariants")}</small>
                                            ) : (
                                              <div className="erp-prod-summary-cell">
                                                <div className="erp-prod-summary-top">
                                                  {singleVariant ? (
                                                    <button
                                                      type="button"
                                                      className="erp-inline-trigger tabular-nums"
                                                      title={copy("erpInvQuickStockBtn")}
                                                      onClick={() =>
                                                        setQuickStockTarget({
                                                          productId: p.id,
                                                          productTitle: p.titleVi,
                                                          variant: singleVariant,
                                                        })
                                                      }
                                                    >
                                                      <StatusBadge
                                                        tone={
                                                          hasOutOfStock
                                                            ? "error"
                                                            : hasLowStock
                                                              ? "rose"
                                                              : "celestial"
                                                        }
                                                      >
                                                        {copy("erpInvTotalStock")}: {totalStock}
                                                      </StatusBadge>
                                                    </button>
                                                  ) : (
                                                    <StatusBadge
                                                      tone={
                                                        hasOutOfStock
                                                          ? "error"
                                                          : hasLowStock
                                                            ? "rose"
                                                            : "celestial"
                                                      }
                                                    >
                                                      {copy("erpInvTotalStock")}: {totalStock} ·{" "}
                                                      {copy("erpInvVariantsCount").replace(
                                                        "{n}",
                                                        String(variants.length),
                                                      )}
                                                    </StatusBadge>
                                                  )}
                                                  {hasSale && (
                                                    <StatusBadge tone="gold">
                                                      {copy("erpInvFilterOnSale")}
                                                    </StatusBadge>
                                                  )}
                                                </div>
                                                <div className="erp-prod-summary-sub tabular-nums">
                                                  {minPrice !== null && (
                                                    <span className="erp-money">
                                                      {minPrice === maxPrice
                                                        ? `${minPrice.toLocaleString(locale)}đ`
                                                        : `${minPrice.toLocaleString(locale)}đ – ${maxPrice!.toLocaleString(locale)}đ`}
                                                    </span>
                                                  )}
                                                  {singleVariant && (
                                                    <button
                                                      type="button"
                                                      className="erp-inline-link"
                                                      title={copy("erpInvQuickPriceBtn")}
                                                      onClick={() =>
                                                        setQuickPriceTarget({
                                                          productId: p.id,
                                                          productTitle: p.titleVi,
                                                          variant: singleVariant,
                                                        })
                                                      }
                                                    >
                                                      {singleVariant.sku} · {label(singleVariant.stockMode)}
                                                    </button>
                                                  )}
                                                </div>
                                              </div>
                                            )}
                                          </td>
                                          <td>
                                            <div className="erp-actions">
                                              <Button
                                                variant={p.isPublished ? "secondary" : "primary"}
                                                state={publishingId === p.id ? "loading" : "default"}
                                                disabled={
                                                  publishingId !== null ||
                                                  (!p.isPublished && !readiness.ready)
                                                }
                                                title={
                                                  !p.isPublished && !readiness.ready
                                                    ? missingHint
                                                    : undefined
                                                }
                                                onClick={() => togglePublish(p)}
                                              >
                                                {p.isPublished
                                                  ? copy("erpProdUnpublish")
                                                  : copy("erpProdPublish")}
                                              </Button>
                                              <Button
                                                variant="secondary"
                                                onClick={() => openEditor(p.id)}
                                              >
                                                {copy("erp165")}
                                              </Button>
                                              <Button
                                                variant="secondary"
                                                state={duplicatingId === p.id ? "loading" : "default"}
                                                disabled={duplicatingId !== null}
                                                title={copy("erpInvDuplicate")}
                                                aria-label={`${copy("erpInvDuplicate")}: ${p.titleVi}`}
                                                onClick={() => duplicateOne(p)}
                                              >
                                                <Copy size={13} aria-hidden="true" />
                                              </Button>
                                              {p.isPublished && (
                                                <a
                                                  className="ww-button erp-icon-link"
                                                  data-variant="secondary"
                                                  href={`/san-pham/${p.slug}`}
                                                  target="_blank"
                                                  rel="noreferrer"
                                                  title={copy("erpInvViewShop")}
                                                  aria-label={`${copy("erpInvViewShop")}: ${p.titleVi}`}
                                                >
                                                  <ExternalLink size={13} aria-hidden="true" />
                                                </a>
                                              )}
                                            </div>
                                          </td>
                                        </tr>

                                        {isExpanded && (
                                          <tr className="erp-variant-subrow">
                                            <td colSpan={5}>
                                              <div className="erp-variant-drawer-list">
                                                {variants.length === 0 ? (
                                                  <p className="ww-muted">{copy("erpInvNoVariants")}</p>
                                                ) : (
                                                  <table className="erp-subtable">
                                                    <thead>
                                                      <tr>
                                                        <th>{copy("erp54")}</th>
                                                        <th>{copy("erp126")}</th>
                                                        <th>{copy("erp169")}</th>
                                                        <th>{copy("erp214")}</th>
                                                        <th>{copy("erp170")}</th>
                                                        <th>{copy("erp75")}</th>
                                                      </tr>
                                                    </thead>
                                                    <tbody>
                                                      {variants.map((v) => {
                                                        const vLow =
                                                          v.stockQuantity > 0 &&
                                                          v.stockQuantity <= v.lowStockThreshold;
                                                        const vOut = v.stockQuantity <= 0;
                                                        return (
                                                          <tr key={v.id}>
                                                            <td className="tabular-nums">
                                                              <strong>{v.sku}</strong>
                                                            </td>
                                                            <td>
                                                              {v.nameVi}
                                                              {!v.isActive && (
                                                                <>
                                                                  {" "}
                                                                  <StatusBadge tone="rose">
                                                                    {copy("erp239")}
                                                                  </StatusBadge>
                                                                </>
                                                              )}
                                                            </td>
                                                            <td>
                                                              <button
                                                                type="button"
                                                                className="erp-inline-trigger tabular-nums"
                                                                title={copy("erpInvQuickStockBtn")}
                                                                onClick={() =>
                                                                  setQuickStockTarget({
                                                                    productId: p.id,
                                                                    productTitle: p.titleVi,
                                                                    variant: v,
                                                                  })
                                                                }
                                                              >
                                                                <StatusBadge
                                                                  tone={
                                                                    vOut
                                                                      ? "error"
                                                                      : vLow
                                                                        ? "rose"
                                                                        : "celestial"
                                                                  }
                                                                >
                                                                  {v.stockQuantity} (≤ {v.lowStockThreshold})
                                                                </StatusBadge>
                                                                <Pencil size={12} aria-hidden="true" />
                                                              </button>
                                                            </td>
                                                            <td>
                                                              <button
                                                                type="button"
                                                                className="erp-inline-trigger erp-money tabular-nums"
                                                                title={copy("erpInvQuickPriceBtn")}
                                                                onClick={() =>
                                                                  setQuickPriceTarget({
                                                                    productId: p.id,
                                                                    productTitle: p.titleVi,
                                                                    variant: v,
                                                                  })
                                                                }
                                                              >
                                                                <span>
                                                                  {v.price.toLocaleString(locale)}đ
                                                                  {v.salePrice !== null && (
                                                                    <small className="erp-sale-chip">
                                                                      {" "}→ {v.salePrice.toLocaleString(locale)}đ
                                                                    </small>
                                                                  )}
                                                                </span>
                                                                <Pencil size={12} aria-hidden="true" />
                                                              </button>
                                                            </td>
                                                            <td>
                                                              <button
                                                                type="button"
                                                                className="erp-inline-trigger"
                                                                title={copy("erpInvQuickPriceBtn")}
                                                                onClick={() =>
                                                                  setQuickPriceTarget({
                                                                    productId: p.id,
                                                                    productTitle: p.titleVi,
                                                                    variant: v,
                                                                  })
                                                                }
                                                              >
                                                                <StatusBadge tone={stockModeTone(v.stockMode)}>
                                                                  {label(v.stockMode)}
                                                                </StatusBadge>
                                                                <small className="ww-muted">
                                                                  {v.etaText ?? copy("erp164")}
                                                                </small>
                                                              </button>
                                                            </td>
                                                            <td>
                                                              <Button
                                                                type="button"
                                                                variant="secondary"
                                                                onClick={() =>
                                                                  setQuickStockTarget({
                                                                    productId: p.id,
                                                                    productTitle: p.titleVi,
                                                                    variant: v,
                                                                  })
                                                                }
                                                              >
                                                                {copy("erpInvQuickStockBtn")}
                                                              </Button>
                                                            </td>
                                                          </tr>
                                                        );
                                                      })}
                                                    </tbody>
                                                  </table>
                                                )}
                                              </div>
                                            </td>
                                          </tr>
                                        )}
                                      </Fragment>
                                    );
                                  })}
                                </tbody>
                              </table>
                              {!rows.length && <p className="erp-panel">{copy("erp166")}</p>}
                            </div>
                            <Pager
                              page={page}
                              onPage={setPage}
                              total={products.data.meta?.total ?? 0}
                            />
                          </>
                        )}
                      </BoneSkeleton>
                    </div>
                  </div>
                </>
              )}
            </section>
          ) : activeTab === "studios" ? (
            <StudiosPanel />
          ) : activeTab === "tags" ? (
            <TagsPanel />
          ) : activeTab === "reviews" ? (
            <ReviewsPanel />
          ) : (
            <ComboEditor />
          )}
        </>
      ) : (
        <>
          <div className="erp-saved-views" role="group" aria-label={copy("erp74")}>
            <button
              type="button"
              className="erp-tab"
              aria-pressed={staffStockMode === ""}
              onClick={() => {
                setStaffStockMode("");
                setPage(1);
              }}
            >
              {copy("erpStaffInvFilterAll")}
            </button>
            {STAFF_STOCK_MODES.map((mode) => (
              <button
                key={mode}
                type="button"
                className="erp-tab"
                aria-pressed={staffStockMode === mode}
                onClick={() => {
                  setStaffStockMode(mode);
                  setPage(1);
                }}
              >
                {label(mode)}
              </button>
            ))}
          </div>
          <div className="erp-actions erp-filter-bar">
            <label className="erp-filter-search">
              {copy("erp167")}
              <input
                type="search"
                className="ww-input"
                maxLength={255}
                value={q}
                onChange={(e) => {
                  setQ(e.target.value);
                  setPage(1);
                }}
              />
            </label>
            {(q.trim() || staffStockMode) && (
              <Button
                type="button"
                variant="secondary"
                onClick={() => {
                  setQ("");
                  setStaffStockMode("");
                  setPage(1);
                }}
              >
                {copy("erpInvClearFilters")}
              </Button>
            )}
          </div>
          <ErpState error={inventory.error} retry={inventory.retry} />
          <div className="ww-soft-refresh" data-fetching={inventory.fetching ? "true" : undefined}>
            {inventory.fetching && <span className="ww-refresh-bar" aria-hidden="true" />}
            <div className="ww-soft-refresh-body">
              <BoneSkeleton
                name="erp-staff-inventory-table"
                surface="erp"
                loading={inventory.loading}
                fixture={<ErpTableFixture cols={6} rows={6} />}
              >
                {inventory.data && (
                  <>
                    <div className="erp-table-wrap" tabIndex={0} role="region" aria-label={copy("tableScrollHint")}>
                      <p className="erp-table-hint">{copy("tableScrollHint")}</p>
                      <table className="erp-table">
                        <thead>
                          <tr>
                            <th>{copy("erp168")}</th>
                            <th>{copy("erp54")}</th>
                            <th>{copy("erpStaffInvPriceCol")}</th>
                            <th>{copy("erp169")}</th>
                            <th>{copy("erp74")} / {copy("erp170")}</th>
                            <th>{copy("erp75")}</th>
                          </tr>
                        </thead>
                        <tbody>
                          {inventory.data.data.map((v) => {
                            const isLow =
                              v.stockMode === "IN_STOCK" &&
                              v.lowStockThreshold !== undefined &&
                              v.stockQuantity <= v.lowStockThreshold;
                            const storeUrl =
                              v.product.slug && typeof window !== "undefined"
                                ? `${window.location.origin}/san-pham/${v.product.slug}`
                                : v.product.slug
                                  ? `/san-pham/${v.product.slug}`
                                  : null;
                            return (
                              <tr key={v.id}>
                                <td>
                                  <div className="erp-prod-cell">
                                    <div className="erp-prod-thumb" data-theme="dark">
                                      {v.product.coverUrl ? (
                                        // eslint-disable-next-line @next/next/no-img-element
                                        <img src={v.product.coverUrl} alt="" loading="lazy" />
                                      ) : (
                                        <span className="erp-prod-thumb-fallback" aria-hidden="true">✦</span>
                                      )}
                                    </div>
                                    <div className="erp-prod-meta">
                                      <strong>{v.product.titleVi}</strong>
                                      <small className="ww-muted">{v.nameVi}</small>
                                    </div>
                                  </div>
                                </td>
                                <td className="tabular-nums">
                                  <strong>{v.sku}</strong>
                                </td>
                                <td className="erp-money tabular-nums">
                                  {v.isOnSale ? (
                                    <div className="erp-status-stack">
                                      <strong>{v.effectivePrice.toLocaleString(locale)}đ</strong>
                                      <small className="ww-muted" style={{ textDecoration: "line-through" }}>
                                        {v.price.toLocaleString(locale)}đ
                                      </small>
                                    </div>
                                  ) : (
                                    `${v.price.toLocaleString(locale)}đ`
                                  )}
                                </td>
                                <td className="tabular-nums">
                                  <StatusBadge
                                    tone={
                                      v.stockQuantity <= 0
                                        ? "error"
                                        : isLow
                                          ? "rose"
                                          : "celestial"
                                    }
                                  >
                                    {v.stockQuantity}
                                  </StatusBadge>
                                </td>
                                <td>
                                  <div className="erp-status-stack">
                                    <StatusBadge tone={stockModeTone(v.stockMode)}>
                                      {label(v.stockMode)}
                                    </StatusBadge>
                                    {v.etaText && <small className="ww-muted">{v.etaText}</small>}
                                  </div>
                                </td>
                                <td>
                                  <div className="erp-actions">
                                    <Button
                                      type="button"
                                      variant="secondary"
                                      data-copied={copiedKey === `sku:${v.id}` ? "true" : undefined}
                                      onClick={() => handleCopyQuick(`sku:${v.id}`, v.sku)}
                                    >
                                      {copiedKey === `sku:${v.id}` ? (
                                        <Check size={13} aria-hidden="true" />
                                      ) : (
                                        <Copy size={13} aria-hidden="true" />
                                      )}
                                      <span>{copy("erpStaffInvCopySku")}</span>
                                    </Button>
                                    {storeUrl && v.product.isPublished !== false && (
                                      <Button
                                        type="button"
                                        variant="secondary"
                                        data-copied={copiedKey === `link:${v.id}` ? "true" : undefined}
                                        onClick={() => handleCopyQuick(`link:${v.id}`, storeUrl)}
                                      >
                                        {copiedKey === `link:${v.id}` ? (
                                          <Check size={13} aria-hidden="true" />
                                        ) : (
                                          <Link2 size={13} aria-hidden="true" />
                                        )}
                                        <span>{copy("erpStaffInvCopyLink")}</span>
                                      </Button>
                                    )}
                                  </div>
                                </td>
                              </tr>
                            );
                          })}
                        </tbody>
                      </table>
                      {!inventory.data.data.length && (
                        <p className="erp-panel">{copy("erp171")}</p>
                      )}
                    </div>
                    <Pager
                      page={page}
                      onPage={setPage}
                      total={inventory.data.meta?.total ?? 0}
                    />
                  </>
                )}
              </BoneSkeleton>
            </div>
          </div>
        </>
      )}
      {excel && (
        <InventoryExcelModal close={() => setExcel(false)} saved={reload} />
      )}
      {selected && (
        <ProductEditor
          id={selected}
          close={closeEditor}
          onSwitchProduct={(nextId) => openEditor(nextId)}
          saved={(savedId?: string) => {
            reload();
            if (savedId) flashProductRow(savedId);
          }}
        />
      )}
      {quickStockTarget && (
        <QuickStockModal
          target={quickStockTarget}
          onClose={() => setQuickStockTarget(null)}
          onSaved={(productId) => {
            reload();
            flashProductRow(productId);
          }}
        />
      )}
      {quickPriceTarget && (
        <QuickPriceEtaModal
          target={quickPriceTarget}
          onClose={() => setQuickPriceTarget(null)}
          onSaved={(productId) => {
            reload();
            flashProductRow(productId);
          }}
        />
      )}
    </>
  );
}
