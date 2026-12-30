import type { Combo, Product, ProductMedia } from '@/types/catalog.types';
import type { Locale, MemberTier } from '@/types/common.types';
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

export function resolveProductTitle(
  product: Pick<Product, 'title' | 'titleVi' | 'titleEn'>,
  locale: Locale,
): string {
  const preferred =
    locale === 'vi'
      ? product.titleVi?.trim()
      : (product.titleEn?.trim() || product.titleVi?.trim());
  return preferred || product.title;
}

export function dedupeMetaParts(
  parts: readonly (string | null | undefined)[],
  exclude?: string | null,
): string[] {
  const seen = new Set<string>();
  if (exclude?.trim()) seen.add(exclude.trim().toLowerCase());
  const out: string[] = [];
  for (const raw of parts) {
    const value = raw?.trim();
    if (!value) continue;
    const key = value.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(value);
  }
  return out;
}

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
