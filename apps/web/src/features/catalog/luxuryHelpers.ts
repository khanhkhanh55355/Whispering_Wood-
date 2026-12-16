import type { Combo, Product, ProductMedia, StockMode } from '@/types/catalog.types';
import type { Locale, MemberTier, Vnd } from '@/types/common.types';
import type { Order, OrderItem } from '@/types/orders.types';
import type { MessageKey } from '@/lib/i18n';

export const PLACEHOLDER_COVER_URL = '/assets/placeholders/deck-placeholder.png';
export const VIP_LIFETIME_THRESHOLD = 10000;

export interface MediaEntry {
  coverUrl: string;
  slug: string;
}

export interface MediaLookup {
  byVariantId: Map<string, MediaEntry>;
  byComboId: Map<string, MediaEntry>;
}

export interface EditorialSpotlight {
  kind: 'COMBO' | 'EDITION';
  id: string;
  title: string;
  description: string | null;
  href: string;
  coverUrl: string;
  stockMode: StockMode;
  etaText: string | null;
  price: Vnd;
  originalPrice: Vnd | null;
  savings: Vnd;
}

export interface OwnedDeckItem {
  variantId: string;
  productTitle: string;
  variantName: string;
  quantity: number;
  coverUrl: string;
  href: string | null;
}

export interface TierProgress {
  currentTier: MemberTier;
  isVip: boolean;
  threshold: number;
  remainingPoints: number;
  progressPct: number;
}

export const CURATED_SEARCH_TOPICS: readonly { key: MessageKey; href: string }[] = [
  { key: 'presetInStock', href: '/san-pham?stockMode=IN_STOCK' },
  { key: 'presetGilded', href: '/san-pham?hasEdgeFinish=true' },
  { key: 'presetBeginner', href: '/san-pham?level=BEGINNER' },
  { key: 'searchTopicCombos', href: '/combo' },
  { key: 'presetOnSale', href: '/san-pham?onSale=true' },
];

export function resolveCoverMedia(media: readonly Pick<ProductMedia, 'mediaType' | 'role' | 'url'>[] | undefined): string {
  if (!media || media.length === 0) return PLACEHOLDER_COVER_URL;
  const images = media.filter(item => item.mediaType === 'IMAGE' && item.url);
  const cover = images.find(item => item.role === 'COVER') ?? images[0];
  return cover?.url || PLACEHOLDER_COVER_URL;
}

/**
 * Selects homepage "Tuyển chọn từ khu rừng" cards:
 * 1. Published products with an active PRE_ORDER variant come first (newest first).
 * 2. Remaining slots fill with newest available (non-OUT_OF_STOCK) products.
 * 3. If still short, falls back to remaining newest published products so the grid never empties.
 */
export function selectForestPicks(
  preOrderProducts: readonly Product[],
  newestProducts: readonly Product[],
  limit = 3,
): Product[] {
  if (limit <= 0) return [];
  const picked: Product[] = [];
  const seen = new Set<string>();

  const pushUnique = (product: Product) => {
    if (picked.length >= limit || seen.has(product.id) || product.isPublished === false) return;
    seen.add(product.id);
    picked.push(product);
  };

  const hasPreOrder = (product: Product) => product.variants.some(v => v.stockMode === 'PRE_ORDER');
  const hasAvailable = (product: Product) => product.variants.some(v => v.stockMode !== 'OUT_OF_STOCK');

  for (const product of preOrderProducts) {
    if (hasPreOrder(product)) pushUnique(product);
  }
  for (const product of newestProducts) {
    if (hasPreOrder(product)) pushUnique(product);
  }
  for (const product of newestProducts) {
    if (hasAvailable(product)) pushUnique(product);
  }
  for (const product of newestProducts) {
    pushUnique(product);
  }

  return picked;
}

export function buildMediaLookup(
  products: readonly Pick<Product, 'slug' | 'media' | 'variants'>[],
  combos: readonly Pick<Combo, 'id' | 'slug' | 'coverUrl' | 'items'>[],
): MediaLookup {
  const byVariantId = new Map<string, MediaEntry>();
  for (const product of products) {
    const coverUrl = resolveCoverMedia(product.media);
    for (const variant of product.variants) {
      byVariantId.set(variant.id, { coverUrl, slug: product.slug });
    }
  }

  const byComboId = new Map<string, MediaEntry>();
  for (const combo of combos) {
    let coverUrl = combo.coverUrl || '';
    if (!coverUrl && combo.items?.length) {
      for (const item of combo.items) {
        const hit = byVariantId.get(item.variantId);
        if (hit?.coverUrl) {
          coverUrl = hit.coverUrl;
          break;
        }
      }
    }
    byComboId.set(combo.id, {
      coverUrl: coverUrl || PLACEHOLDER_COVER_URL,
      slug: combo.slug,
    });
  }

  return { byVariantId, byComboId };
}

export function selectEditorialSpotlight(
  combos: readonly Combo[],
  products: readonly Product[],
  locale: Locale,
): EditorialSpotlight | null {
  const publishedCombo = combos.find(combo => combo.isPublished !== false);
  if (publishedCombo) {
    const originalTotal = publishedCombo.items.reduce(
      (sum, item) => sum + (item.variant?.price ?? 0) * item.quantity,
      0,
    );
    const savings = Math.max(0, originalTotal - publishedCombo.comboPrice);
    const title = locale === 'en' ? publishedCombo.titleEn || publishedCombo.titleVi : publishedCombo.titleVi;
    return {
      kind: 'COMBO',
      id: publishedCombo.id,
      title,
      description: publishedCombo.description,
      href: `/combo/${publishedCombo.slug}`,
      coverUrl: publishedCombo.coverUrl || PLACEHOLDER_COVER_URL,
      stockMode: publishedCombo.effectiveStockMode,
      etaText: null,
      price: publishedCombo.comboPrice,
      originalPrice: savings > 0 ? originalTotal : null,
      savings,
    };
  }

  const limitedProduct = products.find(
    product => product.isPublished !== false && product.variants.some(variant => variant.isLimited),
  );
  if (limitedProduct) {
    const featuredVariant =
      limitedProduct.variants.find(variant => variant.isLimited) ?? limitedProduct.variants[0];
    if (!featuredVariant) return null;
    const savings = Math.max(0, featuredVariant.price - featuredVariant.effectivePrice);
    return {
      kind: 'EDITION',
      id: limitedProduct.id,
      title: limitedProduct.title || (locale === 'en' ? limitedProduct.titleEn || limitedProduct.titleVi : limitedProduct.titleVi),
      description: limitedProduct.shortSummary,
      href: `/san-pham/${limitedProduct.slug}?variant=${encodeURIComponent(featuredVariant.slug || featuredVariant.id)}`,
      coverUrl: resolveCoverMedia(limitedProduct.media),
      stockMode: featuredVariant.stockMode,
      etaText: featuredVariant.etaText,
      price: featuredVariant.effectivePrice,
      originalPrice: savings > 0 ? featuredVariant.price : null,
      savings,
    };
  }

  return null;
}

export function buildOwnedCollection(
  orders: readonly (Pick<Order, 'status'> & { items: readonly Pick<OrderItem, 'variantId' | 'comboId' | 'productTitle' | 'variantName' | 'quantity'>[] })[],
  lookup: MediaLookup,
): OwnedDeckItem[] {
  const byVariant = new Map<string, OwnedDeckItem>();
  for (const order of orders) {
    if (order.status !== 'COMPLETED') continue;
    for (const item of order.items) {
      const existing = byVariant.get(item.variantId);
      if (existing) {
        existing.quantity += item.quantity;
        continue;
      }
      const media = lookup.byVariantId.get(item.variantId);
      byVariant.set(item.variantId, {
        variantId: item.variantId,
        productTitle: item.productTitle,
        variantName: item.variantName,
        quantity: item.quantity,
        coverUrl: media?.coverUrl ?? PLACEHOLDER_COVER_URL,
        href: media ? `/san-pham/${media.slug}` : null,
      });
    }
  }
  return Array.from(byVariant.values());
}

export function computeTierProgress(tier: MemberTier, lifetimePoints: number): TierProgress {
  const safePoints = Math.max(0, Math.floor(Number.isFinite(lifetimePoints) ? lifetimePoints : 0));
  const isVip = tier === 'VIP' || safePoints >= VIP_LIFETIME_THRESHOLD;
  if (isVip) {
    return {
      currentTier: 'VIP',
      isVip: true,
      threshold: VIP_LIFETIME_THRESHOLD,
      remainingPoints: 0,
      progressPct: 100,
    };
  }
  return {
    currentTier: 'STANDARD',
    isVip: false,
    threshold: VIP_LIFETIME_THRESHOLD,
    remainingPoints: Math.max(0, VIP_LIFETIME_THRESHOLD - safePoints),
    progressPct: Math.min(99, Math.floor((safePoints / VIP_LIFETIME_THRESHOLD) * 100)),
  };
}
