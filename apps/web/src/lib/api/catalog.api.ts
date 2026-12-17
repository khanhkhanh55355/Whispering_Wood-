import type * as C from '@/types/catalog.types';
import type { Locale } from '@/types/common.types';
import { get, post, segment, type ApiOptions } from './client';
export const catalogApi = {
  health: () => get<{ status: 'ok'; db: 'connected'; timestamp: string }>('/health'),
  config: () => get<C.StoreConfig>('/store/config'),
  policy: (slug: string, locale: Locale = 'vi') => get<C.PublicPolicy>(`/policies/${segment(slug)}`, { locale }),
  products: (query?: C.CatalogFilters) => get<C.Product[]>('/products', query),
  product: (slug: string, locale: Locale = 'vi', options?: ApiOptions, reviews?: Pick<C.ProductDetailQuery, 'reviewPage' | 'reviewLimit'>) => get<C.ProductDetail>(`/products/${segment(slug)}`, { locale, ...reviews }, options),
  combos: (query?: { page?: number; limit?: number }) => get<C.Combo[]>('/combos', query),
  combo: (slug: string) => get<C.Combo>(`/combos/${segment(slug)}`),
  review: (id: string, body: C.ReviewInput) => post<C.ReviewSubmission>(`/products/${segment(id)}/reviews`, body),
  subscribeBackInStock: (variantId: string, body: C.BackInStockRequest) => post<C.BackInStockResponse>(`/products/variants/${segment(variantId)}/back-in-stock`, body),
};
