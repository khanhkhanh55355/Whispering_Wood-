"use client";
import Link from "next/link";
import { useLocale } from "@/features/account/AppProviders";
import { type RecentlyViewedItem } from "../recentlyViewed";
import { formatMoney } from "@/lib/format";
import { StockLabel } from "@/components/store/DeckCard";
import { ProgressiveImage } from "@/components/ui/ProgressiveImage";
export function RecentlyViewedProducts({
  items,
  onClear,
}: {
  items: RecentlyViewedItem[];
  onClear?: () => void;
}) {
  const { t, locale } = useLocale();
  return (
    <section className="ww-stack ww-pdp-discovery">
      <div className="ww-section-head">
        <h2>{t("recentlyViewed")}</h2>
        {onClear && (
          <button type="button" className="ww-text-link" onClick={onClear}>
            {t("clearHistory")}
          </button>
        )}
      </div>
      <div className="ww-product-grid">
        {items.map((item) => (
          <article className="ww-deck" key={item.id}>
            <Link data-theme="dark" className="ww-deck-media" href={`/san-pham/${item.slug}`}>
              <ProgressiveImage
                src={item.coverUrl}
                cloudinaryWidth={480}
                alt={item.title}
                width={480}
                height={560}
                loading="lazy"
              />
              <StockLabel mode={item.stockMode} eta={item.etaText} />
            </Link>
            <div className="ww-deck-body">
              <h3>
                <Link href={`/san-pham/${item.slug}`}>{item.title}</Link>
              </h3>
              <div className="ww-price-row">
                <span className="ww-price tabular-nums">
                  {formatMoney(item.effectivePrice, locale)}
                  {item.isOnSale && <del>{formatMoney(item.price, locale)}</del>}
                </span>
                <Link className="ww-text-link" href={`/san-pham/${item.slug}`}>
                  {t("details")} ↗
                </Link>
              </div>
            </div>
          </article>
        ))}
      </div>
    </section>
  );
}
