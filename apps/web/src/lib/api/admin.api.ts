import type * as C from '@/types/catalog.types';
import type * as A from '@/types/auth.types';
import type * as O from '@/types/orders.types';
import type * as S from '@/types/support.types';
import type * as AdminTypes from '@/types/admin.types';
import type { Locale } from '@/types/common.types';
import { api, get, post, patch, put, remove, segment, type ApiOptions } from './client';
type PageQuery = { page?: number; limit?: number };
export type AdminProduct = C.Product;
type Resources = { studios: C.Studio; products: AdminProduct; combos: C.Combo; vouchers: C.Voucher; banners: C.Banner; certificates: C.StudioCertificate; tags: C.Tag; categories: C.Category; policies: C.PolicyPage; reviews: C.AdminReview };
function accounts(group: 'customers' | 'staff') {
  const path = `/admin/${group}`;
  return {
    list: (query?: AdminTypes.AdminAccountsQuery, options?: ApiOptions) => get<A.UserProfile[]>(path, query, options),
    detail: (id: string) => get<A.UserProfile>(`${path}/${segment(id)}`),
    create: (body: A.AdminCreateAccountRequest) => post<A.UserProfile>(path, body),
    update: (id: string, body: A.AdminUpdateAccountRequest) => patch<A.UserProfile>(`${path}/${segment(id)}`, body),
    delete: (id: string, body: A.ReasonRequest) => remove(`${path}/${segment(id)}`, body),
  };
}
export const adminApi = {
  analytics: (query: AdminTypes.AnalyticsRange | AdminTypes.AnalyticsQuery = '30d') =>
    get<AdminTypes.AdminAnalytics>('/admin/analytics', typeof query === 'string' ? { range: query } : query),
  dashboard: () => get<AdminTypes.AdminDashboard>('/admin/dashboard'),
  orders: (query?: S.StaffOrderQuery, options?: ApiOptions) => get<S.StaffOrder[]>('/admin/orders', query, options),
  exportOrders: (query?: S.StaffOrderQuery) => api('/admin/orders/export', { query, binary: true }),
  order: (id: string) => get<S.StaffOrder>(`/admin/orders/${segment(id)}`),
  cancel: (id: string, body: A.ReasonRequest) => post<O.Order>(`/admin/orders/${segment(id)}/cancel`, body),
  refund: (id: string, body: O.RefundRequest) => post<O.RefundRecord>(`/admin/orders/${segment(id)}/refund`, body),
  unmatched: (query?: PageQuery) => get<O.UnmatchedPayment[]>('/admin/sepay/unmatched', query),
  paymentJournal: (query?: AdminTypes.AdminJournalQuery) => get<O.PaymentJournalEntry[]>('/admin/sepay/transactions', query),
  refundJournal: (query?: AdminTypes.AdminJournalQuery) => get<O.RefundJournalEntry[]>('/admin/refunds', query),
  orderFinance: (id: string) => get<O.OrderFinance>(`/admin/orders/${segment(id)}/finance`),
  matchPayment: (body: O.ManualMatchRequest) => post<O.Order>('/admin/sepay/unmatched', body),
  customers: {
    ...accounts('customers'),
    restore: (id: string, body: A.ReasonRequest) => post<A.UserProfile>(`/admin/customers/${segment(id)}/restore`, body),
  },
  staff: {
    ...accounts('staff'),
    resetTotp: (id: string, body: A.ReasonRequest) => post<A.UserProfile>(`/admin/staff/${segment(id)}/reset-totp`, body),
  },
  list: <K extends keyof Resources>(resource: K, query?: PageQuery) => get<Resources[K][]>(`/admin/${resource}`, query),
  detail: <K extends keyof Resources>(resource: K, id: string) => get<Resources[K]>(`/admin/${resource}/${segment(id)}`),
  products: (query?: AdminTypes.AdminProductsQuery, options?: ApiOptions) => get<AdminProduct[]>('/admin/products', query, options),
  bulkProducts: (body: AdminTypes.BulkProductsRequest) => post<AdminTypes.BulkProductsResult>('/admin/products/bulk', body),
  duplicateProduct: (id: string) => post<AdminProduct>(`/admin/products/${segment(id)}/duplicate`),
  inventory: (query?: AdminTypes.AdminInventoryQuery) => get<AdminTypes.AdminInventoryRow[]>('/admin/inventory', query),
  createStudio: (body: C.StudioInput) => post<C.Studio>('/admin/studios', body),
  updateStudio: (id: string, body: C.StudioPatchInput) => patch<C.Studio>(`/admin/studios/${segment(id)}`, body),
  createProduct: (body: C.ProductCreateInput) => post<AdminProduct>('/admin/products', body),
  updateProduct: (id: string, body: C.ProductPatchInput) => patch<AdminProduct>(`/admin/products/${segment(id)}`, body),
  deleteProduct: (id: string) => remove(`/admin/products/${segment(id)}`),
  createVariant: (id: string, body: C.VariantCreateInput) => post<C.ProductVariant>(`/admin/products/${segment(id)}/variants`, body),
  updateVariant: (id: string, variant: string, body: C.VariantPatchInput) => patch<C.ProductVariant>(`/admin/products/${segment(id)}/variants/${segment(variant)}`, body),
  deleteVariant: (id: string, variant: string) => remove(`/admin/products/${segment(id)}/variants/${segment(variant)}`),
  translation: (id: string, locale: Locale, body: C.TranslationInput) => put<C.ProductTranslation>(`/admin/products/${segment(id)}/translations/${locale}`, body),
  deleteTranslation: (id: string, locale: Locale) => remove(`/admin/products/${segment(id)}/translations/${locale}`),
  media: (id: string, media: C.MediaInput[]) => put<C.ProductMedia[]>(`/admin/products/${segment(id)}/media`, { media }),
  tags: (id: string, tagIds: string[]) => put<{ tagIds: string[] }>(`/admin/products/${segment(id)}/tags`, { tagIds }),
  createCombo: (body: C.ComboInput) => post<C.Combo>('/admin/combos', body),
  updateCombo: (id: string, body: Partial<C.ComboInput>) => patch<C.Combo>(`/admin/combos/${segment(id)}`, body),
  deleteCombo: (id: string) => remove(`/admin/combos/${segment(id)}`),
  createVoucher: (body: C.VoucherInput) => post<C.Voucher>('/admin/vouchers', body),
  updateVoucher: (id: string, body: Partial<C.VoucherInput>) => patch<C.Voucher>(`/admin/vouchers/${segment(id)}`, body),
  deleteVoucher: (id: string) => remove(`/admin/vouchers/${segment(id)}`),
  createBanner: (body: C.BannerInput) => post<C.Banner>('/admin/banners', body),
  updateBanner: (id: string, body: Partial<C.BannerInput>) => patch<C.Banner>(`/admin/banners/${segment(id)}`, body),
  deleteBanner: (id: string) => remove(`/admin/banners/${segment(id)}`),
  createCertificate: (body: C.StudioCertificateInput) => post<C.StudioCertificate>('/admin/certificates', body),
  updateCertificate: (id: string, body: C.StudioCertificatePatchInput) => patch<C.StudioCertificate>(`/admin/certificates/${segment(id)}`, body),
  deleteCertificate: (id: string) => remove(`/admin/certificates/${segment(id)}`),
  createTag: (body: C.TagInput) => post<C.Tag>('/admin/tags', body),
  updateTag: (id: string, body: Partial<C.TagInput>) => patch<C.Tag>(`/admin/tags/${segment(id)}`, body),
  deleteTag: (id: string) => remove(`/admin/tags/${segment(id)}`),
  createCategory: (body: Pick<C.Category, 'code' | 'slug'> & { imageUrl?: string | null; sortOrder?: number }) => post<C.Category>('/admin/categories', body),
  updateCategory: (id: string, body: Partial<Pick<C.Category, 'slug' | 'imageUrl' | 'sortOrder'>>) => patch<C.Category>(`/admin/categories/${segment(id)}`, body),
  deleteCategory: (id: string) => remove(`/admin/categories/${segment(id)}`),
  savePolicy: (slug: string, body: C.PolicyInput) => put<C.PolicyPage>(`/admin/policies/${segment(slug)}`, body),
  deletePolicy: (id: string) => remove(`/admin/policies/${segment(id)}`),
  posts: (query?: C.AdminPostsQuery) => get<C.AdminShopPost[]>('/admin/posts', query),
  post: (id: string) => get<C.AdminShopPost>(`/admin/posts/${segment(id)}`),
  createPost: (body: C.ShopPostInput) => post<C.AdminShopPost>('/admin/posts', body),
  updatePost: (id: string, body: C.ShopPostPatchInput) => patch<C.AdminShopPost>(`/admin/posts/${segment(id)}`, body),
  deletePost: (id: string) => remove(`/admin/posts/${segment(id)}`),
  reviews: (query?: AdminTypes.AdminReviewsQuery) => get<C.AdminReview[]>('/admin/reviews', query),
  moderateReview: (id: string, isVisible: boolean) => patch<C.AdminReview>(`/admin/reviews/${segment(id)}`, { isVisible }),
  deleteReview: (id: string) => remove(`/admin/reviews/${segment(id)}`),
  settings: () => get<C.StoreSetting>('/admin/settings'),
  updateSettings: (body: C.SettingsInput) => put<C.StoreSetting>('/admin/settings', body),
  auditLogs: (query?: AdminTypes.AdminAuditLogsQuery) => get<C.AuditLog[]>('/admin/audit-logs', query),
  adjustInventory: (body: C.InventoryAdjustment) => post<C.ProductVariant>('/admin/inventory/adjust', body),
  importInventory: (file: Blob, dryRun = true, dryRunSnapshotHash?: string) => {
    const isCsv = file.type === 'text/csv' || ('name' in file && typeof (file as File).name === 'string' && (file as File).name.toLowerCase().endsWith('.csv'));
    return post<C.InventoryImportResult>('/admin/inventory/import-excel', file, { query: { dryRun, dryRunSnapshotHash }, headers: { 'Content-Type': isCsv ? 'text/csv' : 'application/octet-stream' } });
  },
  exportInventory: (
    format: 'xlsx' | 'csv' = 'xlsx',
    options?: { template?: boolean; productIds?: string[] },
  ) =>
    api('/admin/inventory/export-excel', {
      query: {
        format,
        ...(options?.template ? { template: 'true' } : {}),
        ...(options?.productIds?.length ? { productIds: options.productIds.join(',') } : {}),
      },
      binary: true,
    }),
  signMedia: (body: AdminTypes.AdminMediaSignRequest) => post<S.MediaUploadSignature>('/admin/media/sign', body),
};
