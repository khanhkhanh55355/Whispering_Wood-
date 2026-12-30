import { useLocale } from '@/features/account/AppProviders';
import {
  buildBreadcrumbJsonLd,
  schemaAvailability,
  toAbsoluteUrl,
  truncateMetaDescription,
} from '@/lib/seo';
import type { ProductDetail } from '@/types/catalog.types';

export function buildProductStructuredData(
  product: ProductDetail | undefined,
  selected: ProductDetail['variants'][number] | undefined,
  media: ProductDetail['media'],
  t: ReturnType<typeof useLocale>['t'],
) {
  const productPath = product ? `/san-pham/${encodeURIComponent(product.slug)}` : '';
  const productUrl = product ? toAbsoluteUrl(productPath) : '';

  const activeVariants = product?.variants.filter((v) => v.isActive) ?? [];
  const offerVariants = activeVariants.length > 0 ? activeVariants : selected ? [selected] : [];
  const offersList = offerVariants.map((variant) => ({
    '@type': 'Offer',
    url:
      offerVariants.length > 1
        ? toAbsoluteUrl(`${productPath}?variant=${encodeURIComponent(variant.slug)}`)
        : productUrl,
    sku: variant.sku,
    priceCurrency: 'VND',
    price: variant.effectivePrice,
    itemCondition: 'https://schema.org/NewCondition',
    availability: schemaAvailability(variant.stockMode),
  }));

  const productJsonLd =
    product && selected
      ? {
          '@context': 'https://schema.org',
          '@type': 'Product',
          name: product.title,
          description:
            truncateMetaDescription(product.shortSummary || product.storyMarkdown, 300, '') ||
            undefined,
          sku: selected.sku,
          url: productUrl,
          image: media
            .filter((m) => m.mediaType === 'IMAGE' && m.url)
            .map((m) => toAbsoluteUrl(m.url)),
          brand: product.publisher ? { '@type': 'Brand', name: product.publisher } : undefined,
          offers: offersList.length === 1 ? offersList[0] : offersList,
          ...(product.ratingCount > 0
            ? {
                aggregateRating: {
                  '@type': 'AggregateRating',
                  ratingValue: Number(product.ratingAvg),
                  reviewCount: product.ratingCount,
                },
              }
            : {}),
        }
      : null;

  const breadcrumbJsonLd = product
    ? buildBreadcrumbJsonLd([
        { name: t('home'), path: '/' },
        { name: t('productsNav'), path: '/san-pham' },
        { name: product.title, path: productPath },
      ])
    : null;

  return { productJsonLd, breadcrumbJsonLd };
}
