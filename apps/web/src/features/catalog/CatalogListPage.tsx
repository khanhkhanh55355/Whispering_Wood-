"use client";
import { JsonLd } from '@/components/ui/JsonLd';
import { useRouter, useSearchParams } from "next/navigation";
import { useState } from "react";
import { LayoutGrid, List, X } from "lucide-react";
import { useLocale } from "@/features/account/AppProviders";
import { useResource } from "./useResource";
import { catalogApi } from "@/lib/api/catalog.api";
import { formatMoney } from "@/lib/format";
import type { CatalogFilters, Product } from "@/types/catalog.types";
import type { ApiSuccess } from "@/types/common.types";
import { buildBreadcrumbJsonLd } from "@/lib/seo";
import { DeckCard } from "@/components/store/DeckCard";
import { FilterSidebar } from "@/components/store/FilterSidebar";
import { StoreStates } from "@/components/store/StoreStates";
import { Button } from "@/components/ui/Button";
import { BoneSkeleton } from "@/components/ui/BoneSkeleton";
import { DeckGridFixture } from "@/components/ui/SkeletonFixtures";
import { resolveCategoryMessageKey } from "./categoryNav";

import { useStoreConfig } from './useStoreConfig';
import { CATALOG_LIMITS, CATALOG_SORTS } from './catalogQuery';

export { CATALOG_LIMITS, CATALOG_SORTS };

export interface CatalogPageProps {
  initialData?: ApiSuccess<Product[]>;
  initialSearch?: string;
}

export function CatalogPage({ initialData, initialSearch }: CatalogPageProps = {}) {
  const { locale, t, label } = useLocale();
  const params = useSearchParams();
  const { config } = useStoreConfig();
  const router = useRouter();
  const [view, setView] = useState<"grid" | "list">("grid");

  const rawLimit = Number(params.get("limit"));
  const limit = CATALOG_LIMITS.includes(rawLimit as (typeof CATALOG_LIMITS)[number])
    ? rawLimit
    : 12;
  const rawSort = params.get("sort") ?? "newest";
  const sort = CATALOG_SORTS.includes(rawSort as (typeof CATALOG_SORTS)[number])
    ? rawSort
    : "newest";

  const query = Object.fromEntries(params) as Record<string, unknown>;
  for (const field of ["minPrice", "maxPrice", "page", "limit"])
    if (query[field]) query[field] = Number(query[field]);
  for (const flag of ["isOwnBrand", "onSale", "hasEdgeFinish"])
    if (query[flag] !== undefined) query[flag] = query[flag] === "true";
  if (params.has("tags"))
    query.tags = params
      .getAll("tags")
      .flatMap((value) => value.split(","))
      .filter(Boolean);
  if (params.has("slugs"))
    query.slugs = params
      .getAll("slugs")
      .flatMap((value) => value.split(","))
      .map((value) => value.trim())
      .filter(Boolean);

  const matchesInitial =
    locale === "vi" &&
    initialSearch !== undefined &&
    params.toString() === initialSearch &&
    initialData !== undefined;

  const resource = useResource(
    () => catalogApi.products({ ...(query as CatalogFilters), locale, limit }),
    `products:${params}:${locale}:${limit}`,
    true,
    {
      keepPreviousData: true,
      initialData: matchesInitial ? initialData : undefined,
      skipInitialFetch: matchesInitial,
    },
  );
  const page = Number(params.get("page")) || 1;
  const total = resource.data?.meta?.total ?? 0;
  const categoryKey = resolveCategoryMessageKey(params.get("category"));
  const heading = categoryKey ? `${t("productsNav")} / ${t(categoryKey)}` : t("productsNav");

  const updateToolbarParam = (key: "sort" | "limit", value: string) => {
    const next = new URLSearchParams(params);
    next.set(key, value);
    next.delete("page");
    router.push(`/san-pham?${next}`);
  };

  const togglePreset = (key: string, value: string) => {
    const next = new URLSearchParams(params);
    if (next.get(key) === value) next.delete(key);
    else next.set(key, value);
    next.delete("page");
    router.push(`/san-pham${next.size ? `?${next}` : ""}`);
  };

  const removeFilter = (key: string) => {
    const next = new URLSearchParams(params);
    next.delete(key);
    next.delete("page");
    router.push(`/san-pham${next.size ? `?${next}` : ""}`);
  };

  const clearAllFilters = () => {
    const next = new URLSearchParams();
    if (params.get("sort")) next.set("sort", params.get("sort")!);
    if (params.get("limit")) next.set("limit", params.get("limit")!);
    router.push(`/san-pham${next.size ? `?${next}` : ""}`);
  };

  const changePage = (nextPage: number) => {
    const q = new URLSearchParams(params);
    q.set("page", String(nextPage));
    router.push(`/san-pham?${q}`);
  };

  const activeChips: { key: string; text: string }[] = [];
  if (params.get("q")) activeChips.push({ key: "q", text: `“${params.get("q")}”` });
  if (params.get("category"))
    activeChips.push({
      key: "category",
      text: categoryKey ? t(categoryKey) : label(params.get("category")!),
    });
  if (params.get("system")) activeChips.push({ key: "system", text: label(params.get("system")!) });
  if (params.get("stockMode"))
    activeChips.push({ key: "stockMode", text: label(params.get("stockMode")!) });
  if (params.get("studio")) {
    const studio = config?.studios.find(s => s.slug === params.get("studio"));
    activeChips.push({ key: "studio", text: studio?.slug === "other" ? t("studioOther") : studio?.name ?? t("studio") });
  }
  if (params.get("level")) activeChips.push({ key: "level", text: label(params.get("level")!) });
  if (params.get("onSale") === "true") activeChips.push({ key: "onSale", text: t("filterOnSale") });
  if (params.get("hasEdgeFinish") === "true")
    activeChips.push({ key: "hasEdgeFinish", text: t("filterGilded") });
  if (params.get("minPrice"))
    activeChips.push({
      key: "minPrice",
      text: `≥ ${formatMoney(Number(params.get("minPrice")), locale)}`,
    });
  if (params.get("maxPrice"))
    activeChips.push({
      key: "maxPrice",
      text: `≤ ${formatMoney(Number(params.get("maxPrice")), locale)}`,
    });
  if (params.get("tags"))
    activeChips.push({ key: "tags", text: `#${params.getAll("tags").join(", ")}` });
  if (params.has("slugs")) {
    const slugList = params
      .getAll("slugs")
      .flatMap((value) => value.split(","))
      .map((value) => value.trim())
      .filter(Boolean);
    if (slugList.length) {
      activeChips.push({
        key: "slugs",
        text: `${t("filterSelectedDecks")} (${slugList.length})`,
      });
    }
  }

  const presets = [
    { key: "stockMode", value: "IN_STOCK", label: t("presetInStock") },
    { key: "level", value: "BEGINNER", label: t("presetBeginner") },
    { key: "hasEdgeFinish", value: "true", label: t("presetGilded") },
    { key: "onSale", value: "true", label: t("presetOnSale") },
  ] as const;

  const breadcrumbPath = params.get("category")
    ? `/san-pham?category=${encodeURIComponent(params.get("category")!)}`
    : "/san-pham";
  const breadcrumbJsonLd = buildBreadcrumbJsonLd([
    { name: t("home"), path: "/" },
    { name: heading, path: breadcrumbPath },
  ]);

  return (
    <main className="ww-store-page">
      <JsonLd data={breadcrumbJsonLd} />
      <div className="ww-section-head">
        <div>
          <h1>{heading}</h1>
        </div>
        <div className="ww-catalog-toolbar">
          <p className="ww-catalog-count tabular-nums">
            {total} {t("productsCount")}
          </p>
          <select
            name="sort"
            className="ww-input ww-toolbar-select"
            aria-label={t("sort")}
            value={sort}
            onChange={(event) => updateToolbarParam("sort", event.target.value)}
          >
            {CATALOG_SORTS.map((value) => (
              <option key={value} value={value}>
                {t(value)}
              </option>
            ))}
          </select>
          <label className="ww-toolbar-show">
            <span>{t("perPage")}:</span>
            <select
              name="limit"
              className="ww-input ww-toolbar-select ww-toolbar-limit tabular-nums"
              aria-label={t("perPage")}
              value={String(limit)}
              onChange={(event) => updateToolbarParam("limit", event.target.value)}
            >
              {CATALOG_LIMITS.map((size) => (
                <option key={size} value={size}>
                  {size}
                </option>
              ))}
            </select>
          </label>
          <div className="ww-view-switch" role="group" aria-label={t("gridView")}>
            <button
              type="button"
              className="ww-view-btn"
              aria-label={t("gridView")}
              aria-pressed={view === "grid"}
              onClick={() => setView("grid")}
            >
              <LayoutGrid size={18} aria-hidden="true" />
            </button>
            <button
              type="button"
              className="ww-view-btn"
              aria-label={t("listView")}
              aria-pressed={view === "list"}
              onClick={() => setView("list")}
            >
              <List size={18} aria-hidden="true" />
            </button>
          </div>
        </div>
      </div>

      <div className="ww-preset-strip" role="group" aria-label={t("filters")}>
        {presets.map((preset) => {
          const active = params.get(preset.key) === preset.value;
          return (
            <button
              key={`${preset.key}:${preset.value}`}
              type="button"
              className="ww-preset-btn"
              aria-pressed={active}
              onClick={() => togglePreset(preset.key, preset.value)}
            >
              {preset.label}
            </button>
          );
        })}
      </div>

      {activeChips.length > 0 && (
        <div className="ww-active-chips" role="region" aria-label={t("filters")}>
          {activeChips.map((chip) => (
            <button
              key={chip.key}
              type="button"
              className="ww-active-chip"
              aria-label={`${t("removeFilter")}: ${chip.text}`}
              onClick={() => removeFilter(chip.key)}
            >
              <span>{chip.text}</span>
              <X size={13} aria-hidden="true" />
            </button>
          ))}
          <button type="button" className="ww-text-link ww-clear-chips" onClick={clearAllFilters}>
            {t("clearAllFilters")}
          </button>
        </div>
      )}

      <div className="ww-catalog-layout">
        <FilterSidebar
          params={new URLSearchParams(params)}
          apply={(data) => {
            const next = new URLSearchParams();
            for (const [key, value] of data)
              if (String(value).trim()) next.set(key, String(value).trim());
            router.push(`/san-pham?${next}`);
          }}
        />
        <section aria-label={heading}>
          <StoreStates
            error={resource.error}
            retry={resource.retry}
            empty={resource.data?.data.length === 0}
          />
          <div className="ww-soft-refresh" data-fetching={resource.fetching ? "true" : undefined}>
            {resource.fetching && <span className="ww-refresh-bar" aria-hidden="true" />}
            <div className="ww-soft-refresh-body">
              <BoneSkeleton
                name="store-catalog-grid"
                loading={resource.loading}
                fixture={<DeckGridFixture count={6} />}
              >
                <div className="ww-product-grid" data-view={view}>
                  {resource.data?.data.map((product) => (
                    <DeckCard key={product.id} product={product} />
                  ))}
                </div>
              </BoneSkeleton>
            </div>
          </div>
          {total > limit && (
            <div className="ww-pagination">
              <Button variant="secondary" disabled={page <= 1} onClick={() => changePage(page - 1)}>
                {t("previous")}
              </Button>
              <span className="tabular-nums">
                {page} / {Math.ceil(total / limit)}
              </span>
              <Button
                variant="secondary"
                disabled={page * limit >= total}
                onClick={() => changePage(page + 1)}
              >
                {t("next")}
              </Button>
            </div>
          )}
        </section>
      </div>
    </main>
  );
}
