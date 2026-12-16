import { useLocale } from "@/features/account/AppProviders";
import type { ProductDetail } from "@/types/catalog.types";
export function buildProductStructuredData(
  product: ProductDetail | undefined,
  selected: ProductDetail["variants"][number] | undefined,
  media: ProductDetail["media"],
  t: ReturnType<typeof useLocale>["t"],
) {
  const productJsonLd =
    product && selected
      ? {
          "@context": "https://schema.org",
          "@type": "Product",
          name: product.title,
          description: product.shortSummary ?? undefined,
          sku: selected.sku,
          image: media.filter((m) => m.mediaType === "IMAGE").map((m) => m.url),
          brand: product.publisher ? { "@type": "Brand", name: product.publisher } : undefined,
          offers: {
            "@type": "Offer",
            priceCurrency: "VND",
            price: selected.effectivePrice,
            availability:
              selected.stockMode === "IN_STOCK"
                ? "https://schema.org/InStock"
                : selected.stockMode === "PRE_ORDER"
                  ? "https://schema.org/PreOrder"
                  : selected.stockMode === "ORDER"
                    ? "https://schema.org/BackOrder"
                    : "https://schema.org/OutOfStock",
          },
          ...(product.ratingCount > 0
            ? {
                aggregateRating: {
                  "@type": "AggregateRating",
                  ratingValue: Number(product.ratingAvg),
                  reviewCount: product.ratingCount,
                },
              }
            : {}),
        }
      : null;
  const breadcrumbJsonLd = product
    ? {
        "@context": "https://schema.org",
        "@type": "BreadcrumbList",
        itemListElement: [
          { "@type": "ListItem", position: 1, name: t("home"), item: "/" },
          { "@type": "ListItem", position: 2, name: t("productsNav"), item: "/san-pham" },
          {
            "@type": "ListItem",
            position: 3,
            name: product.title,
            item: `/san-pham/${product.slug}`,
          },
        ],
      }
    : null;
  return { productJsonLd, breadcrumbJsonLd };
}
