import type { ISODate, Locale, Vnd, Role } from './common.types';

export type OriginCountry = 'CN' | 'VN' | 'US' | 'EU' | 'JP' | 'KR' | 'OTHER';
export type CategoryCode = 'TAROT' | 'ORACLE' | 'LENORMAND' | 'ACCESSORY' | 'OTHER';
export type TarotSystem = 'RWS' | 'THOTH' | 'MARSEILLE' | 'OTHER';
export type SkillLevel = 'BEGINNER' | 'INTERMEDIATE' | 'COLLECTOR';
export type StockMode = 'IN_STOCK' | 'ORDER' | 'PRE_ORDER' | 'OUT_OF_STOCK';
export type CollectorBadge = 'LIMITED' | 'OUT_OF_PRINT';
export interface Studio { id: string; slug: string; name: string; sortOrder: number; isActive: boolean; createdAt: ISODate; updatedAt: ISODate }
export interface StudioInput { slug: string; name: string; sortOrder?: number; isActive?: boolean }
export type StudioPatchInput = Partial<StudioInput>;
export type GuidebookType = 'PRINTED' | 'QR_PDF' | 'NONE';
export interface Category { id: string; code: CategoryCode; slug: string; imageUrl: string | null; sortOrder: number }
export interface ProductTranslation { id: string; productId: string; locale: Locale; title: string; shortSummary: string | null; storyMarkdown: string | null }
export interface ProductVariant {
  id: string; productId: string; sku: string; slug: string; nameVi: string; nameEn: string | null;
  price: Vnd; salePrice: Vnd | null; saleStartAt: ISODate | null; saleEndAt: ISODate | null;
  stockQuantity: number; lowStockThreshold: number; allowOrder: boolean; isPreOrder: boolean;
  etaText: string | null; etaDate: ISODate | null; isLimited: boolean; cardCount: number | null;
  cardSizeMm: string | null; paperGsm: string | null; cardFinish: string | null; edgeFinish: string | null; boxType: string | null;
  guidebookType: GuidebookType; guidebookLang: string | null; warehouseCode: string; isActive: boolean; sortOrder: number;
}
export interface CatalogVariant extends ProductVariant { stockMode: StockMode; isOnSale: boolean; effectivePrice: Vnd }
export interface ProductMedia { id: string; productId: string; variantId: string | null; mediaType: 'IMAGE' | 'VIDEO'; url: string; publicId: string; role: 'COVER' | 'SAMPLE_CARD' | 'FLIP_VIDEO' | 'GALLERY'; sortOrder: number }
export interface Tag { id: string; slug: string; nameVi: string; nameEn: string | null }
export interface CatalogTag extends Tag { name: string }
export interface Product {
  studioId: string | null; studio: Studio | null; isCollectorHighlight: boolean; collectorBadge: CollectorBadge | null; collectorSortOrder: number;
  id: string; categoryId: string; slug: string; titleEn: string; titleVi: string; originCountry: OriginCountry; isOwnBrand: boolean;
  tarotSystem: TarotSystem; skillLevel: SkillLevel; publisher: string | null; author: string | null; illustrator: string | null;
  freeGuidebookUrl: string | null; isPublished: boolean; soldCount: number; ratingAvg: number; ratingCount: number; productKind: string;
  createdAt: ISODate; updatedAt: ISODate; category: Category; translations: ProductTranslation[]; variants: CatalogVariant[]; media: ProductMedia[]; tags: CatalogTag[];
  title: string; shortSummary: string | null; storyMarkdown: string | null; contentLocale: Locale;
}
export interface PublicReview { id: string; authorName: string; rating: number; comment: string; mediaUrls: string[] | null; isVerified: boolean; createdAt: ISODate }
export interface ProductDetail extends Product { reviews: PublicReview[]; reviewsMeta: {page: number; limit: number; total: number}; relatedProducts?: Product[]; relatedCombos?: Combo[]; studioCertificates?: StudioCertificate[] }
export interface WishlistProduct extends Product { addedAt: ISODate }
export interface BackInStockRequest { email: string; locale?: Locale }
export interface BackInStockResponse { id: string; variantId: string; email: string; subscribed: true }
export interface AdminReview extends PublicReview {
  productId: string;
  userId: string | null;
  isVisible: boolean;
  product?: { id: string; slug: string; titleVi: string; titleEn: string } | null;
}
export interface ReviewInput { rating: number; comment: string; mediaUrls?: string[] }
export interface ReviewSubmission extends PublicReview { isVisible: boolean }
export interface ProductDetailQuery { locale?: Locale; reviewPage?: number; reviewLimit?: number }
export interface CatalogFilters {
  studio?: string; collectorHighlight?: boolean; slugs?: string[];
  q?: string; category?: string; originCountry?: OriginCountry; isOwnBrand?: boolean; onSale?: boolean; hasEdgeFinish?: boolean; system?: TarotSystem; level?: SkillLevel; tags?: string[];
  publisher?: string; author?: string; illustrator?: string; stockMode?: StockMode; minPrice?: Vnd; maxPrice?: Vnd;
  sort?: 'newest' | 'bestselling' | 'price_asc' | 'price_desc' | 'collector_order'; locale?: Locale; page?: number; limit?: number;
}
export type VariantCreateInput = Pick<ProductVariant, 'sku' | 'slug' | 'nameVi' | 'price'> & Partial<Omit<ProductVariant, 'id' | 'productId' | 'sku' | 'slug' | 'nameVi' | 'price'>>;
export type VariantPatchInput = Partial<Omit<VariantCreateInput, 'stockQuantity'>>;
export type TranslationInput = Pick<ProductTranslation, 'title'> & Partial<Pick<ProductTranslation, 'shortSummary' | 'storyMarkdown'>>;
export type MediaInput = Pick<ProductMedia, 'mediaType' | 'url' | 'publicId'> & Partial<Pick<ProductMedia, 'variantId' | 'role' | 'sortOrder'>>;
export type ProductInput = Pick<Product, 'categoryId' | 'slug' | 'titleVi' | 'titleEn'> & Partial<Pick<Product, 'studioId' | 'isCollectorHighlight' | 'collectorBadge' | 'collectorSortOrder' | 'originCountry' | 'isOwnBrand' | 'tarotSystem' | 'skillLevel' | 'publisher' | 'author' | 'illustrator' | 'freeGuidebookUrl' | 'isPublished'>>;
export interface ProductCreateInput extends ProductInput { variants?: VariantCreateInput[]; translations?: (TranslationInput & { locale: Locale })[]; media?: MediaInput[]; tagIds?: string[] }
export type ProductPatchInput = Partial<ProductInput>;
export interface ComboItem { id: string; comboId: string; variantId: string; quantity: number; variant: ProductVariant & { product: Pick<Product, 'id' | 'slug' | 'titleVi' | 'titleEn' | 'isPublished'> } }
export interface Combo {
  id: string; slug: string; titleVi: string; titleEn: string | null; description: string | null; comboPrice: Vnd; coverUrl: string | null;
  isPublished: boolean; createdAt: ISODate; items: ComboItem[]; effectiveStock: number; effectiveStockMode: StockMode; showBuySeparately: boolean;
}
export interface ComboInput { slug: string; titleVi: string; titleEn?: string | null; description?: string | null; comboPrice: Vnd; coverUrl?: string | null; isPublished?: boolean; items: { variantId: string; quantity: number }[] }
export interface BannerLocaleContent { title?: string; description?: string }
export type BannerTranslations = Partial<Record<'en', BannerLocaleContent>>;
export interface Banner {
  id: string; title: string; description: string | null; translations: BannerTranslations | null;
  imageUrl: string; mobileUrl: string | null; linkUrl: string | null; postId: string | null;
  postSlug?: string | null; postTitle?: string | null; postStatus?: ShopPostStatus | null;
  startsAt: ISODate | null; endsAt: ISODate | null; sortOrder: number; isActive: boolean;
}
export type BannerInput = Pick<Banner, 'title' | 'imageUrl'> & Partial<Omit<Banner, 'id' | 'title' | 'imageUrl' | 'postSlug' | 'postTitle' | 'postStatus'>>;
export type ShopPostType = 'SALE' | 'PRE_ORDER' | 'RESTOCK' | 'NOTICE' | 'NEWS';
export type ShopPostStatus = 'DRAFT' | 'PUBLISHED' | 'ARCHIVED';
export type CampaignState = 'UPCOMING' | 'ACTIVE' | 'ENDED';
export interface ShopPostTranslation { id: string; postId: string; locale: Locale; title: string; excerpt: string | null; bodyMarkdown: string }
export interface ShopPostVoucher {
  id: string; code: string; discountType: DiscountType; discountValue: number;
  maxDiscount: Vnd | null; minOrderValue: Vnd; startAt: ISODate; endAt: ISODate;
}
export interface PublicPostSummary {
  id: string; slug: string; type: ShopPostType; coverImageUrl: string | null;
  title: string; excerpt: string | null; contentLocale: Locale;
  publishedAt: ISODate; startsAt: ISODate | null; endsAt: ISODate | null;
  campaignState: CampaignState | null; hasActiveVoucher: boolean;
  createdAt: ISODate; updatedAt: ISODate;
}
export interface PublicPostDetail extends Omit<PublicPostSummary, 'hasActiveVoucher'> {
  bodyMarkdown: string; ctaLabel: string | null; ctaUrl: string | null;
  voucher: ShopPostVoucher | null;
}
export interface AdminShopPost {
  id: string; slug: string; type: ShopPostType; status: ShopPostStatus;
  coverImageUrl: string | null; ctaLabel: string | null; ctaUrl: string | null;
  voucherId: string | null; publishedAt: ISODate | null; startsAt: ISODate | null; endsAt: ISODate | null;
  authorId: string | null; createdAt: ISODate; updatedAt: ISODate;
  translations: ShopPostTranslation[];
  voucher: (ShopPostVoucher & { isActive: boolean; usageLimit: number | null; usedCount: number }) | null;
  activeBannerCount: number;
}
export interface ShopPostTranslationInput { locale: Locale; title: string; excerpt?: string | null; bodyMarkdown: string }
export interface ShopPostInput {
  slug?: string; type?: ShopPostType; status?: ShopPostStatus;
  coverImageUrl?: string | null; ctaLabel?: string | null; ctaUrl?: string | null;
  voucherId?: string | null; publishedAt?: ISODate | null; startsAt?: ISODate | null; endsAt?: ISODate | null;
  translations: ShopPostTranslationInput[];
}
export type ShopPostPatchInput = Partial<ShopPostInput>;
export interface PublicPostsQuery { locale?: Locale; type?: ShopPostType; page?: number; limit?: number }
export interface AdminPostsQuery { status?: ShopPostStatus; type?: ShopPostType; q?: string; page?: number; limit?: number }
export interface CertificateStudioSummary { id: string; slug: string; name: string; isActive: boolean; productCount?: number }
export interface StudioCertificate {
  id: string; studioId: string | null; partnerName: string; title: string; description: string | null;
  translations: BannerTranslations | null; imageUrl: string; issuedDate: ISODate | null; sortOrder: number;
  isActive: boolean; createdAt: ISODate; updatedAt: ISODate; studio: CertificateStudioSummary | null;
}
export interface StudioCertificateInput {
  studioId?: string | null; partnerName: string; title: string; description?: string | null;
  translations?: BannerTranslations | null; imageUrl: string; issuedDate?: string | null; sortOrder?: number; isActive?: boolean;
}
export type StudioCertificatePatchInput = Partial<StudioCertificateInput>;
export type TagInput = Pick<Tag, 'slug' | 'nameVi'> & Partial<Pick<Tag, 'nameEn'>>;
export interface PolicyTranslation { id: string; policyPageId: string; locale: Locale; title: string; bodyMarkdown: string }
export interface PolicyPage { id: string; slug: string; updatedAt: ISODate; translations: PolicyTranslation[] }
export interface PublicPolicy { id: string; slug: string; title: string; bodyMarkdown: string; contentLocale: Locale; updatedAt: ISODate }
export interface PolicyInput { translations: Pick<PolicyTranslation, 'locale' | 'title' | 'bodyMarkdown'>[] }
export type DiscountType = 'PERCENT' | 'FIXED';
export type VoucherScope = 'ALL' | 'CATEGORY' | 'PRODUCT';
export interface Voucher {
  id: string; code: string; discountType: DiscountType; discountValue: number; maxDiscount: Vnd | null; minOrderValue: Vnd; scope: VoucherScope; scopeTargetIds: string[] | null;
  excludeSaleItems: boolean; usageLimit: number | null; usedCount: number; perUserLimit: number; startAt: ISODate; endAt: ISODate; isActive: boolean; createdAt: ISODate;
}
export type VoucherInput = Pick<Voucher, 'code' | 'discountType' | 'discountValue' | 'startAt' | 'endAt'> & Partial<Pick<Voucher, 'maxDiscount' | 'minOrderValue' | 'scope' | 'scopeTargetIds' | 'usageLimit' | 'perUserLimit' | 'isActive'>> & { excludeSaleItems?: true };
export interface BirthdayOffer { discountType: DiscountType; discountValue: number; maxDiscount?: Vnd | null; minOrderValue: Vnd; daysBefore: number; daysAfter: number }
export interface BirthdayShopOffer extends BirthdayOffer { perUserLimit?: number }
export interface StoreSetting {
  id: string; reservationMinutes: number; isMaintenanceMode: boolean; maintenanceMessage: string | null; holidayDates: string[] | null; shopBirthdayMonth: number; shopBirthdayDay: number;
  birthdayUserOffer: BirthdayOffer | null; birthdayShopOffer: BirthdayShopOffer | null; maxOrderDiscountPercent: number | null;
  messengerPageUrl: string | null; updatedAt: ISODate;
}
export type SettingsInput = Partial<Omit<StoreSetting, 'id' | 'updatedAt'>>;
export interface StoreConfig { studios: (Studio & {productCount: number})[]; isMaintenanceMode: boolean; maintenanceMessage: string | null; messengerPageUrl: string | null; banners: Banner[]; categories: (Category & { productCount: number })[] }
export interface InventoryAdjustment { variantId: string; delta: number; reason: string }
export interface InventoryChange {
  waitingRestockQty: number;
  row: number;
  sku: string;
  beforeStock: number | null;
  afterStock: number;
  beforePrice: Vnd | null;
  afterPrice: Vnd;
  beforeEtaText?: string | null;
  afterEtaText?: string | null;
  beforeAllowOrder?: boolean | null;
  afterAllowOrder?: boolean;
  beforeIsPreOrder?: boolean | null;
  afterIsPreOrder?: boolean;
  isNew: boolean;
}
export interface InventoryImportResult { dryRunSnapshotHash: string; dryRun: boolean; errors: { row: number; field: string; issue: string }[]; changes: InventoryChange[]; imported: number }
export type JsonValue = string | number | boolean | null | JsonValue[] | { [key: string]: JsonValue };
export interface AuditLog { id: string; actorId: string | null; actorRole: Role | null; action: string; entityType: string; entityId: string; beforeJson: JsonValue | null; afterJson: JsonValue | null; reason: string | null; ipAddress: string | null; createdAt: ISODate }
