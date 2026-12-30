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

export function readRecentlyViewed(excludeId?: string): RecentlyViewedItem[] {
  if (typeof window === 'undefined') return [];
  try {
    const raw = JSON.parse(localStorage.getItem(STORAGE_KEY) ?? '[]') as unknown;
    if (!Array.isArray(raw)) return [];
    return raw.filter((item): item is RecentlyViewedItem => Boolean(item && typeof item === 'object' && 'id' in item && 'slug' in item && (!excludeId || (item as RecentlyViewedItem).id !== excludeId))).slice(0, MAX_ITEMS);
  } catch {
    return [];
  }
}

export function recordRecentlyViewed(product: Product, locale: Locale = 'vi') {
  if (typeof window === 'undefined') return;
  const variant = product.variants.reduce<Product['variants'][number] | undefined>((best, item) => (!best || item.effectivePrice < best.effectivePrice ? item : best), undefined);
  const cover = product.media.find(m => m.mediaType === 'IMAGE' && m.role === 'COVER') ?? product.media.find(m => m.mediaType === 'IMAGE');
  if (!variant) return;
  const entry: RecentlyViewedItem = {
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
  try {
    const next = [entry, ...readRecentlyViewed(product.id)].slice(0, MAX_ITEMS);
    localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
  } catch {
    // Storage may be disabled in private mode.
  }
}
