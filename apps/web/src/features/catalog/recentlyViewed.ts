import type { Product, StockMode } from '@/types/catalog.types';
import type { Locale } from '@/types/common.types';
import { resolveProductTitle } from './luxuryHelpers';

const STORAGE_KEY = 'ww-recently-viewed';
const MAX_ITEMS = 6;

export interface RecentlyViewedItem {
  id: string;
  slug: string;
  title: string;
  coverUrl: string;
  effectivePrice: number;
  price: number;
  isOnSale: boolean;
  stockMode: StockMode;
  etaText: string | null;
}

export function toRecentlyViewedItem(
  product: Product,
  locale: Locale = 'vi',
): RecentlyViewedItem | null {
  const variant = product.variants.reduce<Product['variants'][number] | undefined>(
    (best, item) => (!best || item.effectivePrice < best.effectivePrice ? item : best),
    undefined,
  );
  if (!variant) return null;
  const cover =
    product.media.find((m) => m.mediaType === 'IMAGE' && m.role === 'COVER') ??
    product.media.find((m) => m.mediaType === 'IMAGE');
  return {
    id: product.id,
    slug: product.slug,
    title: resolveProductTitle(product, locale),
    coverUrl: cover?.url ?? '/assets/placeholders/deck-placeholder.png',
    effectivePrice: variant.effectivePrice,
    price: variant.price,
    isOnSale: variant.isOnSale,
    stockMode: variant.stockMode,
    etaText: variant.etaText,
  };
}

export function writeRecentlyViewed(items: RecentlyViewedItem[]) {
  if (typeof window === 'undefined') return;
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(items.slice(0, MAX_ITEMS)));
  } catch {
    // Storage may be disabled in private mode.
  }
}

export function clearRecentlyViewed() {
  if (typeof window === 'undefined') return;
  try {
    localStorage.removeItem(STORAGE_KEY);
  } catch {
    // Storage may be disabled in private mode.
  }
}

export function removeRecentlyViewedBySlug(slug: string) {
  const next = readRecentlyViewed().filter((item) => item.slug !== slug);
  writeRecentlyViewed(next);
}

export function readRecentlyViewed(excludeId?: string): RecentlyViewedItem[] {
  if (typeof window === 'undefined') return [];
  try {
    const raw = JSON.parse(localStorage.getItem(STORAGE_KEY) ?? '[]') as unknown;
    if (!Array.isArray(raw)) return [];
    return raw
      .filter(
        (item): item is RecentlyViewedItem =>
          Boolean(
            item &&
              typeof item === 'object' &&
              'id' in item &&
              'slug' in item &&
              (!excludeId || (item as RecentlyViewedItem).id !== excludeId),
          ),
      )
      .slice(0, MAX_ITEMS);
  } catch {
    return [];
  }
}

export function recordRecentlyViewed(product: Product, locale: Locale = 'vi') {
  const entry = toRecentlyViewedItem(product, locale);
  if (!entry) return;
  writeRecentlyViewed([entry, ...readRecentlyViewed(product.id)]);
}

export function reconcileRecentlyViewed(
  items: readonly RecentlyViewedItem[],
  liveProducts: readonly Product[],
  completeCatalog: boolean,
  locale: Locale = 'vi',
): { kept: RecentlyViewedItem[]; unresolved: RecentlyViewedItem[] } {
  const byId = new Map(liveProducts.map((p) => [p.id, p]));
  const kept: RecentlyViewedItem[] = [];
  const unresolved: RecentlyViewedItem[] = [];
  for (const item of items) {
    const live = byId.get(item.id);
    if (live) {
      if (live.isPublished !== false) {
        const refreshed = toRecentlyViewedItem(live, locale);
        if (refreshed) kept.push(refreshed);
      }
      continue;
    }
    if (!completeCatalog) {
      kept.push(item);
      unresolved.push(item);
    }
  }
  return { kept, unresolved };
}
