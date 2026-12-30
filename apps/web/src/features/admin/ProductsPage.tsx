"use client";
import dynamic from "next/dynamic";
import { useState, type MouseEvent } from "react";
import { ChevronRight } from "lucide-react";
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
import { emitToast } from "@/lib/toast";
import { getPublishReadiness } from "./product-editor/productEditor.helpers";
import { dedupeMetaParts } from "@/features/catalog/luxuryHelpers";
import type * as C from "@/types/catalog.types";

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

type ProductsPageTab = "products" | "combos" | "studios" | "tags";
const PAGE_TABS: ProductsPageTab[] = ["products", "combos", "studios", "tags"];

import { StudiosPanel } from "./StudiosPanel";
import { TagsPanel } from "./TagsPanel";
export function ProductsPage() {
  const { t: copy, locale, label } = useLocale();
  const { user } = useAccount();
  const params = useSearchParams();
  const router = useRouter();
  const path = usePathname();
  const admin = user?.role === "ADMIN";
  const tabParam = params.get("tab");
  const activeTab: ProductsPageTab =
    tabParam && PAGE_TABS.includes(tabParam as ProductsPageTab)
      ? (tabParam as ProductsPageTab)
      : "products";
  const selectTab = (nextTab: ProductsPageTab) => {
    const next = new URLSearchParams(params.toString());
    if (nextTab === "products") next.delete("tab");
    else next.set("tab", nextTab);
    const qs = next.toString();
    router.replace(qs ? `${path}?${qs}` : path, { scroll: false });
  };
  const [page, setPage] = useState(1);
  const [q, setQ] = useState("");
  const [excel, setExcel] = useState(false);
  const [selected, setSelected] = useState<string | null>(null);
  const [publishingId, setPublishingId] = useState<string | null>(null);
  const [highlightedProductId, setHighlightedProductId] = useState<string | null>(null);
  const flashProductRow = (productId: string) => {
    setHighlightedProductId(productId);
    window.setTimeout(() => setHighlightedProductId((prev) => (prev === productId ? null : prev)), 1500);
  };
  const form = useAuthForm();
  const products = useAdminResource(
    () => adminApi.list("products", { page }),
    `products:${page}`,
    activeTab === "products",
    { keepPreviousData: true },
  );
  const inventory = useResource(
    () => staffApi.inventory({ page, q }),
    `inventory:${user?.id}:${page}:${q}`,
    user?.role === "STAFF",
    { keepPreviousData: true },
  );
  const reload = () => {
    if (admin && activeTab === "products") products.retry();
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
            ]}
          />
          {activeTab === "products" ? (
            <section className="erp-form">
              <div className="erp-heading">
                <h2 className="text-2xl">{copy("erp159")}</h2>
                <div className="erp-actions">
                  <Button onClick={() => setSelected("new")}>{copy("erp156")}</Button>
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
                    </div>
                  </details>
                </div>
              </div>
              <ErpState error={products.error} retry={products.retry} />
              <div className="ww-soft-refresh" data-fetching={products.fetching ? "true" : undefined}>
                {products.fetching && <span className="ww-refresh-bar" aria-hidden="true" />}
                <div className="ww-soft-refresh-body">
                  <BoneSkeleton
                    name="erp-products-table"
                    surface="erp"
                    loading={products.loading}
                    fixture={<ErpTableFixture cols={4} rows={5} />}
                  >
                    {products.data && (
                      <>
                        <div className="erp-table-wrap" tabIndex={0} role="region" aria-label={copy("tableScrollHint")}><p className="erp-table-hint">{copy("tableScrollHint")}</p>
                          <table className="erp-table">
                            <thead>
                              <tr>
                                <th>{copy("erp159")}</th>
                                <th>{copy("erp74")}</th>
                                <th>{copy("erp160")}</th>
                                <th>{copy("erp75")}</th>
                              </tr>
                            </thead>
                            <tbody>
                              {products.data.data.map((p) => {
                                const readiness = getPublishReadiness(p);
                                const missing: string[] = [];
                                if (!readiness.hasVariant) missing.push(copy("erpProdMissingVariant"));
                                if (!readiness.hasMedia) missing.push(copy("erpProdMissingMedia"));
                                const missingHint = `${copy("erpProdMissingPrefix")} ${missing.join(", ")}`;
                                return (
                                  <tr
                                    key={p.id}
                                    data-clickable="true"
                                    data-highlighted={highlightedProductId === p.id ? "true" : undefined}
                                    onClick={(event: MouseEvent<HTMLTableRowElement>) => {
                                      if (event.target instanceof Element && event.target.closest("a, button, input, select, textarea, label, [role='button']")) return;
                                      if (window.getSelection()?.toString()) return;
                                      setSelected(p.id);
                                    }}
                                  >
                                    <td>
                                      <span className="erp-row-code">
                                        <span>{p.titleVi}</span>
                                        <ChevronRight size={14} className="erp-row-affordance" aria-hidden="true" />
                                      </span>
                                      {dedupeMetaParts([p.titleEn], p.titleVi).length > 0 && (
                                        <>
                                          <br />
                                          {p.titleEn}
                                        </>
                                      )}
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
                                      {p.variants.map((v) => (
                                        <p key={v.id}>
                                          {v.sku} · {v.stockQuantity} ·{" "}
                                          {v.price.toLocaleString(locale)}
                                          {copy("erp163")} {v.etaText ?? copy("erp164")}
                                        </p>
                                      ))}
                                    </td>
                                    <td>
                                      <div className="erp-actions">
                                        <Button
                                          variant={p.isPublished ? "secondary" : "primary"}
                                          state={publishingId === p.id ? "loading" : "default"}
                                          disabled={publishingId !== null || (!p.isPublished && !readiness.ready)}
                                          title={!p.isPublished && !readiness.ready ? missingHint : undefined}
                                          onClick={() => togglePublish(p)}
                                        >
                                          {p.isPublished ? copy("erpProdUnpublish") : copy("erpProdPublish")}
                                        </Button>
                                        <Button
                                          variant="secondary"
                                          onClick={() => setSelected(p.id)}
                                        >
                                          {copy("erp165")}
                                        </Button>
                                      </div>
                                    </td>
                                  </tr>
                                );
                              })}
                            </tbody>
                          </table>
                          {!products.data.data.length && (
                            <p className="erp-panel">{copy("erp166")}</p>
                          )}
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
            </section>
          ) : activeTab === "studios" ? (
            <StudiosPanel />
          ) : activeTab === "tags" ? (
            <TagsPanel />
          ) : (
            <ComboEditor />
          )}
        </>
      ) : (
        <>
          <label>
            {copy("erp167")}
            <input
              className="ww-input"
              maxLength={255}
              value={q}
              onChange={(e) => {
                setQ(e.target.value);
                setPage(1);
              }}
            />
          </label>
          <ErpState error={inventory.error} retry={inventory.retry} />
          <div className="ww-soft-refresh" data-fetching={inventory.fetching ? "true" : undefined}>
            {inventory.fetching && <span className="ww-refresh-bar" aria-hidden="true" />}
            <div className="ww-soft-refresh-body">
              <ErpState loading={inventory.loading} />
              {inventory.data && (
                <>
                  <div className="erp-table-wrap" tabIndex={0} role="region" aria-label={copy("tableScrollHint")}><p className="erp-table-hint">{copy("tableScrollHint")}</p>
                    <table className="erp-table">
                      <thead>
                        <tr>
                          <th>{copy("erp54")}</th>
                          <th>{copy("erp168")}</th>
                          <th>{copy("erp169")}</th>
                          <th>{copy("erp74")}</th>
                          <th>{copy("erp170")}</th>
                        </tr>
                      </thead>
                      <tbody>
                        {inventory.data.data.map((v) => (
                          <tr key={v.id}>
                            <td>{v.sku}</td>
                            <td>
                              {v.product.titleVi} / {v.nameVi}
                            </td>
                            <td>{v.stockQuantity}</td>
                            <td>
                              <StatusBadge tone={stockModeTone(v.stockMode)}>
                                {label(v.stockMode)}
                              </StatusBadge>
                            </td>
                            <td>{v.etaText ?? "—"}</td>
                          </tr>
                        ))}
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
          close={() => setSelected(null)}
          saved={(savedId?: string) => {
            reload();
            if (savedId) flashProductRow(savedId);
          }}
        />
      )}
    </>
  );
}
