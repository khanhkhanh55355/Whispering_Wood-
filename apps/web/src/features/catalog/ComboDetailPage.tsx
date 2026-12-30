"use client";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useLocale } from "@/features/account/AppProviders";
import { useCart } from "@/features/cart/useCart";
import { useResource } from "./useResource";
import { catalogApi } from "@/lib/api/catalog.api";
import { formatMoney } from "@/lib/format";
import { queryString } from "@/lib/api/client";
import { StockLabel } from "@/components/store/DeckCard";
import { StoreStates } from "@/components/store/StoreStates";
import { Button } from "@/components/ui/Button";
import { BoneSkeleton } from "@/components/ui/BoneSkeleton";
import { DeckGridFixture } from "@/components/ui/SkeletonFixtures";
import { ProgressiveImage } from "@/components/ui/ProgressiveImage";
import { JsonLd } from '@/components/ui/JsonLd';
import { buildBreadcrumbJsonLd, buildComboStructuredData } from '@/lib/seo';
import { useAuthForm } from "@/features/account/useAuthForm";
import type { Combo } from "@/types/catalog.types";
import type { ApiSuccess } from "@/types/common.types";

export interface ComboPageProps {
  slug?: string;
  initialList?: ApiSuccess<Combo[]>;
  initialPage?: number;
  initialCombo?: Combo;
}

export function ComboPage({ slug, initialList, initialPage, initialCombo }: ComboPageProps) {
  const { t, locale, errorText } = useLocale();
  const params = useSearchParams();
  const router = useRouter();
  const page = Number(params.get("page")) || initialPage || 1;
  const cart = useCart();
  const form = useAuthForm();
  const list = useResource(
    () => catalogApi.combos({ page, limit: 12 }),
    `combos:${page}`,
    !slug,
    { initialData: page === (initialPage ?? 1) ? initialList : undefined },
  );
  const detail = useResource(
    () => catalogApi.combo(slug!).then((r) => r.data),
    `combo:${slug}`,
    !!slug,
    { initialData: initialCombo },
  );
  const combos = slug ? (detail.data ? [detail.data] : []) : (list.data?.data ?? []);
  const total = list.data?.meta?.total ?? combos.length;
  const heading = `${t("productsNav")} / ${t("erp111")}`;

  if (slug) {
    const activeCombo = combos[0];
    const { comboJsonLd, breadcrumbJsonLd } = buildComboStructuredData(activeCombo, {
      home: t("home"),
      combos: t("erp111"),
    });
    return (
      <main className="ww-store-page ww-stack">
        {comboJsonLd && <JsonLd data={comboJsonLd} />}
        {breadcrumbJsonLd && <JsonLd data={breadcrumbJsonLd} />}
        <Link className="ww-text-link" href="/combo">
          ← {heading}
        </Link>
        <StoreStates
          loading={detail.loading}
          error={detail.error}
          retry={detail.retry}
          empty={!combos.length && !detail.loading}
        />
        {combos.map((combo) => {
          const comboTitle = locale === "en" ? combo.titleEn || combo.titleVi : combo.titleVi;
          return (
            <article className="ww-pdp-layout" key={combo.id}>
              <div data-theme="dark" className="ww-deck-media">
                <ProgressiveImage
                  src={combo.coverUrl || "/assets/placeholders/deck-placeholder.png"}
                  cloudinaryWidth={960}
                  alt={comboTitle}
                  width={480}
                  height={560}
                  loading="eager"
                  fetchPriority="high"
                />
                <StockLabel mode={combo.effectiveStockMode} />
              </div>
              <div className="ww-deck-body ww-stack">
                <h1>{comboTitle}</h1>
                {combo.description && <p>{combo.description}</p>}
                <p className="ww-price ww-price-large tabular-nums">
                  {formatMoney(combo.comboPrice, locale)}
                </p>
                <ul>
                  {combo.items.map((item) => (
                    <li key={item.id}>
                      {item.quantity} ×{" "}
                      <Link
                        className="ww-text-link"
                        href={`/san-pham/${item.variant.product.slug}?variant=${item.variant.slug}`}
                      >
                        {item.variant.product.titleVi} · {item.variant.nameVi}
                      </Link>
                      {item.variant.etaText && <span> · {item.variant.etaText}</span>}
                    </li>
                  ))}
                </ul>
                <p>{combo.showBuySeparately ? t("comboSeparate") : t("comboTogether")}</p>
                <div className="ww-actions">
                  <Button
                    disabled={
                      !cart.ready || cart.busy || combo.effectiveStockMode === "OUT_OF_STOCK"
                    }
                    state={form.busy ? "loading" : "default"}
                    onClick={() => {
                      void form.run(async () => {
                        await cart.add({
                          comboId: combo.id,
                          quantity: 1,
                          previousUnitPrice: combo.comboPrice,
                        });
                        form.setSuccess(t("addedToCart"));
                        window.dispatchEvent(new Event("ww:open-cart-drawer"));
                      });
                    }}
                  >
                    {t("addToCart")}
                  </Button>
                </div>
              </div>
            </article>
          );
        })}
        {form.error && (
          <p role="alert" className="ww-error">
            {errorText(form.error)}
          </p>
        )}
        {form.success && <p role="status">{form.success}</p>}
      </main>
    );
  }

  const listBreadcrumbJsonLd = buildBreadcrumbJsonLd([
    { name: t("home"), path: "/" },
    { name: t("erp111"), path: "/combo" },
  ]);

  return (
    <main className="ww-store-page ww-stack">
      <JsonLd data={listBreadcrumbJsonLd} />
      <header className="ww-section-head">
        <div>
          <h1>{heading}</h1>
        </div>
        <p className="tabular-nums">
          {total} {t("combosCount")}
        </p>
      </header>
      <div className="ww-combo-stage ww-stack">
        <StoreStates error={list.error} retry={list.retry} empty={!combos.length && !list.loading} />
        {!combos.length && !list.loading && !list.error && (
          <div>
            <Link className="ww-button" href="/san-pham">
              {t("exploreDecks")} ↗
            </Link>
          </div>
        )}
        <BoneSkeleton
          name="store-combo-grid"
          loading={list.loading}
          fixture={<DeckGridFixture count={3} />}
        >
          <div className="ww-product-grid">
          {combos.map((combo) => {
            const comboTitle = locale === "en" ? combo.titleEn || combo.titleVi : combo.titleVi;
            return (
              <article className="ww-deck" key={combo.id}>
                <Link
                  data-theme="dark"
                  className="ww-deck-media"
                  href={`/combo/${combo.slug}`}
                  aria-label={comboTitle}
                >
                  <ProgressiveImage
                    src={combo.coverUrl || "/assets/placeholders/deck-placeholder.png"}
                    cloudinaryWidth={640}
                    alt={comboTitle}
                    width={480}
                    height={560}
                    loading="lazy"
                  />
                  <StockLabel mode={combo.effectiveStockMode} />
                </Link>
                <div className="ww-deck-body">
                  <h3>
                    <Link href={`/combo/${combo.slug}`}>{comboTitle}</Link>
                  </h3>
                  {combo.description && (
                    <p className="ww-muted ww-deck-clamp">{combo.description}</p>
                  )}
                  <div className="ww-price-row">
                    <span className="ww-price tabular-nums">
                      {formatMoney(combo.comboPrice, locale)}
                    </span>
                    <Link className="ww-text-link" href={`/combo/${combo.slug}`}>
                      {t("details")} ↗
                    </Link>
                  </div>
                </div>
              </article>
            );
          })}
          </div>
        </BoneSkeleton>
      </div>
      {total > 12 && (
        <div className="ww-pagination">
          <Button
            variant="secondary"
            disabled={page <= 1}
            onClick={() => router.push(`/combo${queryString({ page: page - 1 })}`)}
          >
            {t("previous")}
          </Button>
          <span>
            {page} / {Math.ceil(total / 12)}
          </span>
          <Button
            variant="secondary"
            disabled={page * 12 >= total}
            onClick={() => router.push(`/combo?page=${page + 1}`)}
          >
            {t("next")}
          </Button>
        </div>
      )}
    </main>
  );
}
