"use client";
import { JsonLd } from '@/components/ui/JsonLd';
import { RecentlyViewedProducts } from "./pdp/RecentlyViewedProducts";
import Link from "next/link";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useEffect, useMemo, useRef, useState } from "react";
import { Heart, ShoppingBag } from "lucide-react";
import { useAccount, useLocale } from "@/features/account/AppProviders";
import { useCart } from "@/features/cart/useCart";
import { useResource } from "./useResource";
import { useWishlist } from "./useWishlist";
import {
  clearRecentlyViewed,
  readRecentlyViewed,
  reconcileRecentlyViewed,
  recordRecentlyViewed,
  removeRecentlyViewedBySlug,
  toRecentlyViewedItem,
  writeRecentlyViewed,
  type RecentlyViewedItem,
} from "./recentlyViewed";
import { dedupeMetaParts, resolveCoverMedia, resolveProductTitle } from "./luxuryHelpers";
import { catalogApi } from "@/lib/api/catalog.api";
import { AppError } from "@/lib/api/client";
import { formatMoney } from "@/lib/format";
import type { ProductDetail } from "@/types/catalog.types";
import { DeckCard, StockLabel } from "@/components/store/DeckCard";
import { DeckCompareTable } from "@/components/store/DeckCompareTable";
import { CountdownTimer } from "@/components/store/CountdownTimer";
import { StoreStates } from "@/components/store/StoreStates";
import { Button } from "@/components/ui/Button";
import { BoneSkeleton } from "@/components/ui/BoneSkeleton";
import { PdpFixture } from "@/components/ui/SkeletonFixtures";
import { ProgressiveImage } from "@/components/ui/ProgressiveImage";
import { useAuthForm } from "@/features/account/useAuthForm";
import { MediaGallery } from "./pdp/MediaGallery";
import { ProductReviewSection } from "./pdp/ProductReviewSection";
import { BackInStockForm } from "./pdp/BackInStockForm";
import { PdpAccordions } from "./pdp/PdpAccordions";
import { buildProductStructuredData } from "./pdp/productStructuredData";
import { ProductStory } from "./pdp/ProductStory";

export function ProductPage({
  slug,
  initialProduct,
}: {
  slug: string;
  initialProduct?: ProductDetail;
}) {
  const { locale, t, label, errorText } = useLocale();
  const params = useSearchParams();
  const router = useRouter();
  const pathname = usePathname();
  const cart = useCart();
  const wishlist = useWishlist();
  const form = useAuthForm();
  const { user } = useAccount();
  const [stockRevision, setStockRevision] = useState(0);
  const [recent, setRecent] = useState<RecentlyViewedItem[]>([]);
  const [stickyVisible, setStickyVisible] = useState(false);
  const [footerVisible, setFooterVisible] = useState(false);
  const ctaRef = useRef<HTMLDivElement>(null);

  const resource = useResource(
    () => catalogApi.product(slug, locale).then((r) => r.data),
    `product:${slug}:${locale}:${stockRevision}`,
    true,
    { initialData: initialProduct },
  );
  const product = resource.data;
  const selected =
    product?.variants.find(
      (v) => v.id === params.get("variant") || v.slug === params.get("variant"),
    ) ?? product?.variants[0];
  const media = useMemo(
    () => product?.media.filter((m) => !m.variantId || m.variantId === selected?.id) ?? [],
    [product, selected?.id],
  );
  const visibleRecent = useMemo(() => {
    const relatedIds = new Set((product?.relatedProducts ?? []).map((item) => item.id));
    return recent.filter((item) => !relatedIds.has(item.id));
  }, [recent, product?.relatedProducts]);

  useEffect(() => {
    if (resource.error instanceof AppError && resource.error.status === 404) {
      removeRecentlyViewedBySlug(slug);
    }
  }, [resource.error, slug]);

  useEffect(() => {
    if (!product) return;
    recordRecentlyViewed(product, locale);
    const stored = readRecentlyViewed(product.id);
    if (!stored.length) {
      setRecent([]);
      return;
    }
    let active = true;
    void (async () => {
      try {
        const res = await catalogApi.products({ locale, limit: 100 });
        if (!active) return;
        const complete = (res.meta?.total ?? res.data.length) <= res.data.length;
        const { kept, unresolved } = reconcileRecentlyViewed(stored, res.data, complete, locale);
        let finalItems = kept;
        if (unresolved.length > 0) {
          const checked = await Promise.all(
            unresolved.map(async (item) => {
              try {
                const detail = await catalogApi.product(item.slug, locale);
                return toRecentlyViewedItem(detail.data, locale);
              } catch {
                return null;
              }
            }),
          );
          if (!active) return;
          const byId = new Map(
            checked.filter((item): item is RecentlyViewedItem => Boolean(item)).map((i) => [i.id, i]),
          );
          const unresolvedIds = new Set(unresolved.map((u) => u.id));
          finalItems = kept
            .map((item) => (unresolvedIds.has(item.id) ? byId.get(item.id) ?? null : item))
            .filter((item): item is RecentlyViewedItem => Boolean(item));
        }
        const currentEntry = toRecentlyViewedItem(product, locale);
        writeRecentlyViewed(currentEntry ? [currentEntry, ...finalItems] : finalItems);
        setRecent(finalItems);
      } catch {
        if (active) setRecent(stored);
      }
    })();
    return () => {
      active = false;
    };
  }, [product, locale]);

  useEffect(() => {
    const node = ctaRef.current;
    if (!node) {
      setStickyVisible(false);
      return;
    }
    const sync = () => {
      const rect = node.getBoundingClientRect();
      setStickyVisible(rect.bottom < 0);
    };
    sync();
    const observer =
      typeof IntersectionObserver !== "undefined"
        ? new IntersectionObserver(sync, { threshold: [0, 1] })
        : null;
    observer?.observe(node);
    window.addEventListener("scroll", sync, { passive: true });
    return () => {
      observer?.disconnect();
      window.removeEventListener("scroll", sync);
    };
  }, [product?.id, selected?.id]);

  useEffect(() => {
    const footer = document.querySelector(".ww-footer");
    if (!footer || typeof IntersectionObserver === "undefined") {
      setFooterVisible(false);
      return;
    }
    const observer = new IntersectionObserver(
      (entries) => {
        setFooterVisible(entries.some((entry) => entry.isIntersecting));
      },
      { threshold: 0.02 },
    );
    observer.observe(footer);
    return () => observer.disconnect();
  }, []);

  const showStickyBar = stickyVisible && !footerVisible;

  useEffect(() => {
    if (showStickyBar) {
      document.documentElement.dataset.pdpSticky = "true";
    } else {
      delete document.documentElement.dataset.pdpSticky;
    }
    return () => {
      delete document.documentElement.dataset.pdpSticky;
    };
  }, [showStickyBar]);
  const { productJsonLd, breadcrumbJsonLd } = buildProductStructuredData(
    product,
    selected,
    media,
    t,
  );

  const isSaved = product ? wishlist.isSaved(product.id) : false;
  const [heartPop, setHeartPop] = useState(false);
  const popTimerRef = useRef<number | null>(null);

  useEffect(
    () => () => {
      if (popTimerRef.current !== null) window.clearTimeout(popTimerRef.current);
    },
    [],
  );

  const triggerHeartPop = () => {
    if (popTimerRef.current !== null) window.clearTimeout(popTimerRef.current);
    setHeartPop(true);
    popTimerRef.current = window.setTimeout(() => {
      setHeartPop(false);
      popTimerRef.current = null;
    }, 360);
  };

  const handleBuyNow = () => {
    if (!selected) return;
    void form.run(async () => {
      await cart.add({
        variantId: selected.id,
        quantity: 1,
        previousUnitPrice: selected.effectivePrice,
      });
      router.push("/thanh-toan");
    });
  };

  const handleAddToCart = () => {
    if (!selected) return;
    void form.run(async () => {
      await cart.add({
        variantId: selected.id,
        quantity: 1,
        previousUnitPrice: selected.effectivePrice,
      });
      form.setSuccess(t("addedToCart"));
      window.dispatchEvent(new Event("ww:open-cart-drawer"));
    });
  };

  return (
    <main className="ww-store-page ww-stack ww-pdp-page">
      {productJsonLd && (
        <JsonLd data={productJsonLd} />
      )}
      {breadcrumbJsonLd && (
        <JsonLd data={breadcrumbJsonLd} />
      )}
      <Link className="ww-text-link" href="/san-pham">
        ← {t("productsNav")}
      </Link>
      <StoreStates error={resource.error} retry={resource.retry} />
      <BoneSkeleton name="store-pdp-detail" loading={resource.loading} fixture={<PdpFixture />}>
        {product && selected && (() => {
          const displayTitle = resolveProductTitle(product, locale);
          const secondaryTitle = locale === "vi" ? product.titleEn : product.titleVi;
          const subtitleParts = dedupeMetaParts(
            [secondaryTitle, product.author, product.illustrator],
            displayTitle,
          );
          return (
          <>
            <div className="ww-pdp-sheet ww-panel">
              <div className="ww-pdp-hero">
                <MediaGallery media={media} title={displayTitle} />
                <section className="ww-stack">
                  <p className="ww-eyebrow">
                    {label(product.tarotSystem)}
                    {!product.tags?.length && <> · {label(product.originCountry)}</>}
                  </p>
                  <div className="ww-pdp-title-row">
                    <h1>{displayTitle}</h1>
                    <button
                      type="button"
                      className="ww-wishlist-btn ww-wishlist-btn--lg"
                      aria-label={isSaved ? t("wishlistSaved") : t("wishlistAdd")}
                      aria-pressed={isSaved}
                      data-pop={heartPop ? "true" : undefined}
                      disabled={wishlist.busyId === product.id}
                      onClick={() => {
                        if (!isSaved) triggerHeartPop();
                        void wishlist.toggle(product.id);
                      }}
                    >
                      <Heart
                        size={18}
                        fill={isSaved ? "currentColor" : "none"}
                        aria-hidden="true"
                      />
                    </button>
                  </div>
                  {subtitleParts.length > 0 && (
                    <p className="ww-muted">{subtitleParts.join(" · ")}</p>
                  )}
                  <div className="ww-pdp-status-row">
                    <StockLabel mode={selected.stockMode} eta={selected.etaText} />
                    {product.tags?.map((tag) => (
                      <Link
                        className="ww-active-chip ww-pdp-tag-chip"
                        key={tag.id}
                        href={`/san-pham?tags=${encodeURIComponent(tag.slug)}`}
                      >
                        {tag.name}
                      </Link>
                    ))}
                  </div>
                  {selected.isLimited && <p className="ww-price">{t("erp222")}</p>}
                  <div className="ww-price-row">
                    <span
                      key={selected.id}
                      className="ww-price ww-price-large ww-price-pulse tabular-nums"
                    >
                      {formatMoney(selected.effectivePrice, locale)}
                      {selected.isOnSale && <del>{formatMoney(selected.price, locale)}</del>}
                    </span>
                    <span className="ww-vip">
                      +{Math.floor(selected.effectivePrice / 1000)} {t("estimatedPoints")}
                    </span>
                  </div>
                  <p className="ww-muted">{t("pointsEstimateHint")}</p>
                  {selected.isOnSale && selected.saleEndAt && (
                    <p>
                      {t("saleEnds")}{" "}
                      <CountdownTimer
                        until={selected.saleEndAt}
                        onExpire={() => setStockRevision((n) => n + 1)}
                      />
                    </p>
                  )}
                  <div className="ww-actions" role="group" aria-label={t("variant")}>
                    {product.variants.map((v) => (
                      <Button
                        key={v.id}
                        variant="secondary"
                        aria-pressed={v.id === selected.id}
                        onClick={() => {
                          const q = new URLSearchParams(params);
                          q.set("variant", v.slug);
                          router.replace(`${pathname}?${q}`, { scroll: false });
                        }}
                      >
                        {locale === "en" ? v.nameEn || v.nameVi : v.nameVi}
                      </Button>
                    ))}
                  </div>
                  <p>{product.shortSummary}</p>
                  <div ref={ctaRef} className="ww-actions ww-pdp-cta-actions">
                    <Button
                      disabled={!cart.ready || cart.busy || selected.stockMode === "OUT_OF_STOCK"}
                      state={form.busy ? "loading" : "default"}
                      onClick={handleBuyNow}
                    >
                      {t("buyNow")}
                    </Button>
                    <Button
                      variant="secondary"
                      disabled={!cart.ready || cart.busy || selected.stockMode === "OUT_OF_STOCK"}
                      onClick={handleAddToCart}
                    >
                      {t("addToCart")}
                    </Button>
                    <Button
                      variant="secondary"
                      onClick={() =>
                        window.dispatchEvent(
                          new CustomEvent("ww:open-chat", {
                            detail: {
                              productId: product.id,
                              productTitle: displayTitle,
                              productSlug: product.slug,
                            },
                          }),
                        )
                      }
                    >
                      {t("askProduct")} ↗
                    </Button>
                  </div>
                  {selected.stockMode === "OUT_OF_STOCK" && (
                    <BackInStockForm variantId={selected.id} />
                  )}
                  {!user &&
                    selected.stockMode !== "IN_STOCK" &&
                    selected.stockMode !== "OUT_OF_STOCK" && (
                      <Link href="/dang-nhap?next=/thanh-toan" className="ww-text-link">
                        {t("orderLogin")}
                      </Link>
                    )}
                  {form.error && (
                    <p role="alert" className="ww-error">
                      {errorText(form.error)}
                    </p>
                  )}
                  {cart.error && <StoreStates error={cart.error} retry={cart.refresh} />}
                  {form.success && <p role="status">{form.success}</p>}
                  <PdpAccordions
                    variant={selected}
                    hasStory={Boolean(product.storyMarkdown || product.freeGuidebookUrl)}
                  />
                </section>
              </div>

              <DeckCompareTable
                id="pdp-compare"
                variants={product.variants}
                selected={selected.id}
              />

              <ProductStory product={product} />

              <ProductReviewSection key={`${product.id}:${locale}`} product={product} />
            </div>

            {product.relatedCombos && product.relatedCombos.length > 0 && (
              <section className="ww-stack ww-pdp-discovery">
                <div className="ww-section-head">
                  <h2>{t("relatedCombos")}</h2>
                  <Link className="ww-text-link" href="/combo">
                    {t("viewAll")} ↗
                  </Link>
                </div>
                <div className="ww-product-grid">
                  {product.relatedCombos.map((combo) => {
                    const comboTitle =
                      locale === "en" ? combo.titleEn || combo.titleVi : combo.titleVi;
                    return (
                      <article className="ww-deck" key={combo.id}>
                        <Link
                          data-theme="dark"
                          className="ww-deck-media"
                          href={`/combo/${combo.slug}`}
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
              </section>
            )}

            {product.relatedProducts && product.relatedProducts.length > 0 && (
              <section className="ww-stack ww-pdp-discovery">
                <div className="ww-section-head">
                  <h2>{t("relatedDecks")}</h2>
                  <Link className="ww-text-link" href="/san-pham">
                    {t("viewAll")} ↗
                  </Link>
                </div>
                <div className="ww-product-grid">
                  {product.relatedProducts.map((item) => (
                    <DeckCard key={item.id} product={item} />
                  ))}
                </div>
              </section>
            )}

            {visibleRecent.length > 0 && (
              <RecentlyViewedProducts
                items={visibleRecent}
                onClear={() => {
                  clearRecentlyViewed();
                  recordRecentlyViewed(product, locale);
                  setRecent([]);
                }}
              />
            )}

            {showStickyBar && (
              <div className="ww-pdp-sticky-bar" role="region" aria-label={displayTitle}>
                <div className="ww-pdp-sticky-inner">
                  <div className="ww-pdp-sticky-info">
                    <span className="ww-pdp-sticky-thumb" data-theme="dark" aria-hidden="true">
                      <ProgressiveImage
                        src={resolveCoverMedia(media)}
                        cloudinaryWidth={100}
                        width={36}
                        height={46}
                        alt=""
                        loading="lazy"
                      />
                    </span>
                    <div className="ww-pdp-sticky-meta">
                      <span className="ww-price ww-pdp-sticky-price tabular-nums">
                        {formatMoney(selected.effectivePrice, locale)}
                      </span>
                      <strong className="ww-pdp-sticky-title">
                        {displayTitle}
                        <span className="ww-muted">
                          {" · "}
                          {locale === "en" ? selected.nameEn || selected.nameVi : selected.nameVi}
                        </span>
                      </strong>
                    </div>
                  </div>
                  <div className="ww-pdp-sticky-actions">
                    <Button
                      variant="secondary"
                      className="ww-pdp-sticky-cart-btn"
                      aria-label={t("addToCart")}
                      disabled={!cart.ready || cart.busy || selected.stockMode === "OUT_OF_STOCK"}
                      onClick={handleAddToCart}
                    >
                      <ShoppingBag size={16} aria-hidden="true" />
                      <span className="ww-pdp-sticky-add-label">{t("addToCart")}</span>
                    </Button>
                    <Button
                      disabled={!cart.ready || cart.busy || selected.stockMode === "OUT_OF_STOCK"}
                      state={form.busy ? "loading" : "default"}
                      onClick={handleBuyNow}
                    >
                      {t("buyNow")}
                    </Button>
                  </div>
                </div>
              </div>
            )}
          </>
          );
        })()}
      </BoneSkeleton>
    </main>
  );
}
