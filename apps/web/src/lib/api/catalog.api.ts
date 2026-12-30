import type * as C from '@/types/catalog.types';
import type { Locale } from '@/types/common.types';
import { get, post, segment, type ApiOptions } from './client';
export const catalogApi = {
  health: () => get<{ status: 'ok'; db: 'connected'; timestamp: string }>('/health'),
  config: (options?: ApiOptions) => get<C.StoreConfig>('/store/config', undefined, options),
  certificates: (studio?: string, options?: ApiOptions) => get<C.StudioCertificate[]>('/certificates', studio ? { studio } : undefined, options),
  policy: (slug: string, locale: Locale = 'vi', options?: ApiOptions) => get<C.PublicPolicy>(`/policies/${segment(slug)}`, { locale }, options),
  posts: (query?: C.PublicPostsQuery, options?: ApiOptions) => get<C.PublicPostSummary[]>('/posts', query, options),
  post: (slug: string, locale: Locale = 'vi', options?: ApiOptions) => get<C.PublicPostDetail>(`/posts/${segment(slug)}`, { locale }, options),
  products: (query?: C.CatalogFilters, options?: ApiOptions) => get<C.Product[]>('/products', query, options),
  product: (slug: string, locale: Locale = 'vi', options?: ApiOptions, reviews?: Pick<C.ProductDetailQuery, 'reviewPage' | 'reviewLimit'>) => get<C.ProductDetail>(`/products/${segment(slug)}`, { locale, ...reviews }, options),
  combos: (query?: { page?: number; limit?: number }, options?: ApiOptions) => get<C.Combo[]>('/combos', query, options),
  combo: (slug: string, options?: ApiOptions) => get<C.Combo>(`/combos/${segment(slug)}`, undefined, options),
  review: (id: string, body: C.ReviewInput) => post<C.ReviewSubmission>(`/products/${segment(id)}/reviews`, body),
  subscribeBackInStock: (variantId: string, body: C.BackInStockRequest) => post<C.BackInStockResponse>(`/products/variants/${segment(variantId)}/back-in-stock`, body),
};
