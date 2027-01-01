import { z } from 'zod';
export const analyticsQuerySchema = z
  .object({
    range: z.enum(['7d', '30d', '90d', '12m']).optional(),
    year: z
      .union([
        z.number().int(),
        z
          .string()
          .regex(/^\d{4}$/)
          .transform(Number),
      ])
      .refine((y) => y >= 2000 && y <= 2100, 'Năm hợp lệ từ 2000 đến 2100')
      .optional(),
    from: z.string().date().optional(),
    to: z.string().date().optional(),
  })
  .strict()
  .superRefine((v, ctx) => {
    const hasRange = v.range !== undefined;
    const hasYear = v.year !== undefined;
    const hasFrom = v.from !== undefined;
    const hasTo = v.to !== undefined;
    const hasCustom = hasFrom || hasTo;
    if ([hasRange, hasYear, hasCustom].filter(Boolean).length > 1) {
      ctx.addIssue({
        code: 'custom',
        path: ['range'],
        message: 'Chỉ chọn một chế độ: mốc nhanh, theo năm hoặc khoảng ngày.',
      });
      return;
    }
    if (hasCustom && (!hasFrom || !hasTo)) {
      ctx.addIssue({
        code: 'custom',
        path: [hasFrom ? 'to' : 'from'],
        message: 'Cần chọn đủ Từ ngày và Đến ngày.',
      });
      return;
    }
    if (v.from && v.to) {
      if (v.from > v.to) {
        ctx.addIssue({
          code: 'custom',
          path: ['from'],
          message: 'Từ ngày không được sau Đến ngày.',
        });
        return;
      }
      const diffDays =
        Math.round(
          (Date.parse(`${v.to}T00:00:00Z`) - Date.parse(`${v.from}T00:00:00Z`)) / 86400000,
        ) + 1;
      if (diffDays > 1826) {
        ctx.addIssue({ code: 'custom', path: ['to'], message: 'Khoảng thời gian tối đa 5 năm.' });
      }
    }
  });
import {
  emailSchema,
  registerSchema,
  profileSchema,
  passwordSchema,
  localeSchema,
  paginationSchema,
} from './auth.schema';
import { catalogPagination, cloudinaryUrl, shopPostTypeSchema } from './catalog.schema';
import { sanitizeSearchQuery } from '../lib/canonical';
export const adminOrderQuery = paginationSchema
  .extend({
    q: z.string().trim().max(255).optional(),
    overdueEta: z
      .union([z.boolean(), z.enum(['true', 'false']).transform((v) => v === 'true')])
      .optional(),
    from: z.string().date().optional(),
    to: z.string().date().optional(),
  })
  .refine((v) => !v.from || !v.to || v.from <= v.to, {
    path: ['to'],
    message: 'Đến ngày phải sau hoặc bằng Từ ngày.',
  });
export const adminAccountsQuery = z.object({
  page: z.coerce.number().int().positive().default(1),
  limit: z.coerce.number().int().min(1).max(100).default(24),
  q: z.string().trim().max(255).optional(),
  tier: z.enum(['STANDARD', 'VIP']).optional(),
  status: z.enum(['ACTIVE', 'SUSPENDED', 'PENDING_DELETION']).optional(),
  totp: z.enum(['ENABLED', 'DISABLED']).optional(),
});
export const adminAuditLogsQuery = catalogPagination
  .extend({
    q: z.string().trim().max(255).optional(),
    action: z.string().trim().max(100).optional(),
    entityType: z.string().trim().max(100).optional(),
    actorRole: z.enum(['ADMIN', 'STAFF', 'MEMBER']).optional(),
    from: z.string().date().optional(),
    to: z.string().date().optional(),
  })
  .refine((v) => !v.from || !v.to || v.from <= v.to, {
    path: ['to'],
    message: 'Đến ngày phải sau hoặc bằng Từ ngày.',
  });
export const adminJournalQuery = z
  .object({
    page: z.coerce.number().int().positive().default(1),
    limit: z.coerce.number().int().min(1).max(100).default(24),
    q: z.string().trim().max(255).optional(),
    from: z.string().date().optional(),
    to: z.string().date().optional(),
  })
  .refine((v) => !v.from || !v.to || v.from <= v.to, {
    path: ['to'],
    message: 'Đến ngày phải sau hoặc bằng Từ ngày.',
  });
export const adminReviewsQuery = catalogPagination.extend({
  q: z.string().trim().max(255).optional(),
  rating: z.coerce.number().int().min(1).max(5).optional(),
  isVisible: z
    .union([z.boolean(), z.enum(['true', 'false']).transform((v) => v === 'true')])
    .optional(),
});
export const accountCreateSchema = registerSchema.extend({
  role: z.enum(['STAFF', 'ADMIN']).optional(),
});
export const accountPatchSchema = profileSchema
  .extend({
    email: emailSchema.optional(),
    role: z.enum(['STAFF', 'ADMIN']).optional(),
    isSuspended: z.boolean().optional(),
    password: passwordSchema.optional(),
    pointsAdjustment: z.number().int().min(-2147483647).max(2147483647).optional(),
    reason: z.string().trim().min(1).max(1000),
  })
  .strict();
export const reasonSchema = z.object({ reason: z.string().trim().min(1).max(1000) }).strict();

export const int = z.number().int().min(0).max(2147483647);
const text = z.string().trim().min(1).max(255);
export const slug = z
  .string()
  .max(200)
  .regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/);
const httpsUrl = z
  .string()
  .url()
  .max(2000)
  .refine((v) => new URL(v).protocol === 'https:', 'HTTPS required');
const linkUrl = z
  .string()
  .max(2000)
  .refine(
    (v) =>
      (v.startsWith('/') && !v.startsWith('//')) ||
      (z.string().url().safeParse(v).success && new URL(v).protocol === 'https:'),
    'Đường dẫn không hợp lệ',
  );
const dateTime = z
  .union([z.string().datetime({ offset: true }), z.date()])
  .transform((v) => new Date(v));
const date = z.union([z.string().date(), z.date()]).transform((v) => new Date(v));
export const translationSchema = z
  .object({
    title: text,
    shortSummary: z.string().max(2000).nullable().optional(),
    storyMarkdown: z.string().max(100000).nullable().optional(),
  })
  .strict();
export const productTranslationSchema = translationSchema.extend({ locale: localeSchema });
export const variantFields = z
  .object({
    sku: text.refine((v) => !/[\r\n\t]/.test(v)),
    slug,
    nameVi: text,
    nameEn: text.nullable().optional(),
    price: int.min(1),
    salePrice: int.min(1).nullable().optional(),
    saleStartAt: dateTime.nullable().optional(),
    saleEndAt: dateTime.nullable().optional(),
    stockQuantity: int.optional(),
    lowStockThreshold: int.optional(),
    allowOrder: z.boolean().optional(),
    isPreOrder: z.boolean().optional(),
    etaText: text.nullable().optional(),
    etaDate: date.nullable().optional(),
    isLimited: z.boolean().optional(),
    cardCount: int.min(1).nullable().optional(),
    cardSizeMm: text.nullable().optional(),
    paperGsm: text.nullable().optional(),
    cardFinish: text.nullable().optional(),
    edgeFinish: text.nullable().optional(),
    boxType: text.nullable().optional(),
    guidebookType: z.enum(['PRINTED', 'QR_PDF', 'NONE']).optional(),
    guidebookLang: text.nullable().optional(),
    warehouseCode: text.optional(),
    isActive: z.boolean().optional(),
    sortOrder: int.optional(),
  })
  .strict();
export function validateVariant(v: z.infer<typeof variantFields>) {
  if ((v.allowOrder || v.isPreOrder) && !v.etaText)
    throw new z.ZodError([
      { code: 'custom', path: ['etaText'], message: 'Hàng Order/Pre-order phải có ETA.' },
    ]);
  if (v.salePrice != null && v.salePrice >= v.price)
    throw new z.ZodError([
      { code: 'custom', path: ['salePrice'], message: 'Giá sale phải thấp hơn giá gốc.' },
    ]);
  if (v.saleStartAt && v.saleEndAt && v.saleStartAt >= v.saleEndAt)
    throw new z.ZodError([
      { code: 'custom', path: ['saleEndAt'], message: 'Thời gian kết thúc không hợp lệ.' },
    ]);
}
export const variantCreateSchema = variantFields.superRefine((v, ctx) => {
  try {
    validateVariant(v);
  } catch (e) {
    if (e instanceof z.ZodError)
      e.issues.forEach((i) => ctx.addIssue({ code: 'custom', path: i.path, message: i.message }));
    else throw e;
  }
});
export const variantPatchSchema = variantFields.omit({ stockQuantity: true }).partial();
export const mediaSchema = z
  .object({
    mediaType: z.enum(['IMAGE', 'VIDEO']),
    url: cloudinaryUrl,
    publicId: text,
    role: z.enum(['COVER', 'SAMPLE_CARD', 'FLIP_VIDEO', 'GALLERY']).optional(),
    sortOrder: int.optional(),
    variantId: z.string().uuid().nullable().optional(),
  })
  .strict();
export const productFields = z
  .object({
    categoryId: z.string().uuid(),
    slug,
    titleEn: text,
    titleVi: text,
    originCountry: z.enum(['CN', 'VN', 'US', 'EU', 'JP', 'KR', 'OTHER']).optional(),
    isOwnBrand: z.boolean().optional(),
    tarotSystem: z.enum(['RWS', 'THOTH', 'MARSEILLE', 'OTHER']).optional(),
    skillLevel: z.enum(['BEGINNER', 'INTERMEDIATE', 'COLLECTOR']).optional(),
    publisher: text.nullable().optional(),
    studioId: z.string().uuid().nullable().optional(),
    isCollectorHighlight: z.boolean().optional(),
    collectorBadge: z.enum(['LIMITED', 'OUT_OF_PRINT']).nullable().optional(),
    collectorSortOrder: int.optional(),
    author: text.nullable().optional(),
    illustrator: text.nullable().optional(),
    freeGuidebookUrl: httpsUrl.nullable().optional(),
    isPublished: z.boolean().optional(),
  })
  .strict();
export const productCreateSchema = productFields.extend({
  variants: z.array(variantCreateSchema).max(100).optional(),
  translations: z.array(productTranslationSchema).max(2).optional(),
  media: z.array(mediaSchema).max(100).optional(),
  tagIds: z.array(z.string().uuid()).max(10).optional(),
});
export const productPatchSchema = productFields.partial();
export const replaceMediaSchema = z.object({ media: z.array(mediaSchema).max(100) }).strict();
export const replaceTagsSchema = z.object({ tagIds: z.array(z.string().uuid()).max(10) }).strict();
export const productVariantParams = z.object({
  id: z.string().uuid(),
  variantId: z.string().uuid(),
});
export const translationParams = z.object({ id: z.string().uuid(), locale: localeSchema });
export const tagSchema = z
  .object({
    slug,
    nameVi: text,
    nameEn: text.nullable().optional(),
  })
  .strict();
export const tagPatchSchema = tagSchema.partial();
export const categorySchema = z
  .object({
    code: z.enum(['TAROT', 'ORACLE', 'LENORMAND', 'ACCESSORY', 'OTHER']),
    slug,
    imageUrl: cloudinaryUrl.nullable().optional(),
    sortOrder: int.optional(),
  })
  .strict();
export const categoryPatchSchema = categorySchema.omit({ code: true }).partial();
export const comboItemSchema = z
  .object({ variantId: z.string().uuid(), quantity: int.min(1) })
  .strict();
export const comboFields = z
  .object({
    slug,
    titleVi: text,
    titleEn: text.nullable().optional(),
    description: z.string().max(10000).nullable().optional(),
    comboPrice: int.min(1),
    coverUrl: cloudinaryUrl.nullable().optional(),
    isPublished: z.boolean().optional(),
  })
  .strict();
export const comboCreateSchema = comboFields
  .extend({ items: z.array(comboItemSchema).min(1).max(100) })
  .refine((v) => new Set(v.items.map((i) => i.variantId)).size === v.items.length, {
    path: ['items'],
    message: 'Biến thể bị trùng.',
  });
export const comboPatchSchema = comboFields
  .partial()
  .extend({ items: z.array(comboItemSchema).min(1).max(100).optional() })
  .refine((v) => !v.items || new Set(v.items.map((i) => i.variantId)).size === v.items.length, {
    path: ['items'],
    message: 'Biến thể bị trùng.',
  });
const bannerLocaleTranslationSchema = z
  .object({
    title: z.string().trim().max(255).optional(),
    description: z.string().trim().max(1000).optional(),
  })
  .strict()
  .transform((v) => {
    const out: { title?: string; description?: string } = {};
    if (v.title) out.title = v.title;
    if (v.description) out.description = v.description;
    return Object.keys(out).length ? out : undefined;
  });
const bannerTranslationsSchema = z
  .object({
    en: bannerLocaleTranslationSchema.optional(),
  })
  .strict()
  .transform((v) => {
    const out: Partial<Record<'en', { title?: string; description?: string }>> = {};
    if (v.en) out.en = v.en;
    return Object.keys(out).length ? out : null;
  });
const bannerFields = z
  .object({
    title: text,
    description: z
      .string()
      .trim()
      .max(1000)
      .nullable()
      .optional()
      .transform((v) => (v === '' ? null : v)),
    translations: bannerTranslationsSchema.nullable().optional(),
    imageUrl: cloudinaryUrl,
    mobileUrl: cloudinaryUrl.nullable().optional(),
    linkUrl: linkUrl.nullable().optional(),
    postId: z.string().uuid().nullable().optional(),
    startsAt: dateTime.nullable().optional(),
    endsAt: dateTime.nullable().optional(),
    sortOrder: int.optional(),
    isActive: z.boolean().optional(),
  })
  .strict();
export const bannerSchema = bannerFields.superRefine((v, ctx) => {
  if (v.startsAt && v.endsAt && v.endsAt <= v.startsAt) {
    ctx.addIssue({
      code: 'custom',
      path: ['endsAt'],
      message: 'Thời gian kết thúc phải sau thời gian bắt đầu.',
    });
  }
});
export const bannerPatchSchema = bannerFields.partial().superRefine((v, ctx) => {
  if (v.startsAt && v.endsAt && v.endsAt <= v.startsAt) {
    ctx.addIssue({
      code: 'custom',
      path: ['endsAt'],
      message: 'Thời gian kết thúc phải sau thời gian bắt đầu.',
    });
  }
});
const certificateDateSchema = z.union([
  z.date(),
  z
    .string()
    .date()
    .transform((value) => new Date(`${value}T00:00:00.000Z`)),
]);
export const certificateSchema = z
  .object({
    studioId: z.string().uuid().nullable().optional(),
    partnerName: z.string().trim().min(1).max(160),
    title: text,
    description: z
      .string()
      .trim()
      .max(1000)
      .nullable()
      .optional()
      .transform((v) => (v === '' ? null : v)),
    translations: bannerTranslationsSchema.nullable().optional(),
    imageUrl: cloudinaryUrl,
    issuedDate: certificateDateSchema.nullable().optional(),
    sortOrder: int.optional(),
    isActive: z.boolean().optional(),
  })
  .strict();
export const certificatePatchSchema = certificateSchema.partial();
export const adminMediaSignSchema = z
  .object({
    mimeType: z.enum(['image/jpeg', 'image/png', 'image/webp', 'video/mp4', 'video/webm']),
    sizeBytes: z.number().int().positive().max(2147483647),
    scope: z.enum(['product', 'banner', 'category', 'certificate', 'post']).default('product'),
    productId: z.string().uuid().optional(),
  })
  .strict()
  .superRefine((v, ctx) => {
    if (v.scope !== 'product' && v.productId)
      ctx.addIssue({
        code: 'custom',
        path: ['productId'],
        message: 'productId chỉ áp dụng cho scope product.',
      });
    if (v.scope !== 'product' && v.mimeType.startsWith('video/'))
      ctx.addIssue({
        code: 'custom',
        path: ['mimeType'],
        message: 'Banner, danh mục, chứng nhận và tin tức chỉ hỗ trợ ảnh JPG, PNG hoặc WebP.',
      });
    const maxBytes = (v.mimeType.startsWith('video/') ? 50 : 10) * 1024 * 1024;
    if (v.sizeBytes > maxBytes)
      ctx.addIssue({
        code: 'custom',
        path: ['sizeBytes'],
        message: 'Ảnh tối đa 10 MB; video tối đa 50 MB.',
      });
  });
export const policySlugParams = z.object({ slug });
export const policySchema = z
  .object({
    translations: z
      .array(
        z
          .object({
            locale: localeSchema,
            title: text,
            bodyMarkdown: z.string().trim().min(1).max(200000),
          })
          .strict(),
      )
      .min(1)
      .max(2),
  })
  .strict()
  .refine(
    (v) => new Set(v.translations.map((t) => t.locale)).size === v.translations.length,
    'Ngôn ngữ bị trùng.',
  );
const offerFields = z.object({
  discountType: z.enum(['PERCENT', 'FIXED']),
  discountValue: int.min(1),
  maxDiscount: int.min(1).nullable().optional(),
  minOrderValue: int,
});
function offerRules(v: z.infer<typeof offerFields>, ctx: z.RefinementCtx) {
  if (v.discountType === 'PERCENT' && (v.discountValue > 100 || !v.maxDiscount))
    ctx.addIssue({
      code: 'custom',
      path: ['discountValue'],
      message: 'Phần trăm phải từ 1–100 và có maxDiscount.',
    });
}
const birthdayOfferFields = offerFields.extend({
  daysBefore: z.number().int().min(0).max(366),
  daysAfter: z.number().int().min(0).max(366),
});
export const birthdayOfferSchema = birthdayOfferFields.strict().superRefine(offerRules);
export const birthdayShopOfferSchema = birthdayOfferFields
  .extend({ perUserLimit: int.min(1).default(1) })
  .strict()
  .superRefine(offerRules);
const voucherCodeSchema = z
  .string()
  .trim()
  .min(1)
  .max(64)
  .regex(/^[A-Za-z0-9_-]+$/, 'Mã giảm giá chỉ gồm chữ, số, dấu gạch ngang hoặc gạch dưới.')
  .transform((v) => v.toUpperCase());
export const voucherFields = offerFields
  .extend({
    code: voucherCodeSchema,
    minOrderValue: int.optional(),
    scope: z.enum(['ALL', 'CATEGORY', 'PRODUCT']).optional(),
    scopeTargetIds: z
      .array(z.string().uuid())
      .max(1000)
      .nullable()
      .optional()
      .transform((v) => (v && v.length === 0 ? null : v)),
    excludeSaleItems: z.literal(true).optional(),
    usageLimit: int.min(1).nullable().optional(),
    perUserLimit: int.min(1).optional(),
    startAt: dateTime,
    endAt: dateTime,
    isActive: z.boolean().optional(),
  })
  .strict();
export function validateVoucher(v: z.infer<typeof voucherFields>) {
  const parsed = offerFields
    .superRefine(offerRules)
    .safeParse({ ...v, minOrderValue: v.minOrderValue ?? 0 });
  if (!parsed.success) throw parsed.error;
  if (v.endAt <= v.startAt)
    throw new z.ZodError([
      { code: 'custom', path: ['endAt'], message: 'Ngày kết thúc phải sau ngày bắt đầu.' },
    ]);
  if (v.scope && v.scope !== 'ALL' && !v.scopeTargetIds?.length)
    throw new z.ZodError([
      { code: 'custom', path: ['scopeTargetIds'], message: 'Phải chọn phạm vi áp dụng.' },
    ]);
}
export const voucherCreateSchema = voucherFields.superRefine((v, ctx) => {
  try {
    validateVoucher(v);
  } catch (e) {
    if (e instanceof z.ZodError)
      e.issues.forEach((i) => ctx.addIssue({ code: 'custom', path: i.path, message: i.message }));
    else throw e;
  }
});
export const voucherPatchSchema = voucherFields.partial();
export const settingsSchema = z
  .object({
    reservationMinutes: z.number().int().min(5).max(20).optional(),
    isMaintenanceMode: z.boolean().optional(),
    maintenanceMessage: z.string().trim().max(2000).nullable().optional(),
    holidayDates: z
      .array(z.string().date())
      .max(366)
      .refine((v) => new Set(v).size === v.length, 'Ngày nghỉ lễ bị trùng.')
      .nullable()
      .optional(),
    shopBirthdayMonth: z.number().int().min(1).max(12).optional(),
    shopBirthdayDay: z.number().int().min(1).max(31).optional(),
    birthdayUserOffer: birthdayOfferSchema.nullable().optional(),
    birthdayShopOffer: birthdayShopOfferSchema.nullable().optional(),
    messengerPageUrl: httpsUrl.nullable().optional(),
    maxOrderDiscountPercent: z.number().int().min(0).max(99).nullable().optional(),
  })
  .strict();
export const inventoryAdjustSchema = z
  .object({
    variantId: z.string().uuid(),
    delta: z
      .number()
      .int()
      .min(-2147483647)
      .max(2147483647)
      .refine((v) => v !== 0),
    reason: z.string().trim().min(1).max(1000),
  })
  .strict();
export const importQuerySchema = z.object({
  dryRunSnapshotHash: z
    .string()
    .regex(/^[a-f0-9]{64}$/)
    .optional(),
  dryRun: z
    .enum(['true', 'false'])
    .default('true')
    .transform((v) => v === 'true'),
});
export const exportQuerySchema = z.object({
  format: z.enum(['xlsx', 'csv']).default('xlsx'),
  template: z
    .union([z.boolean(), z.enum(['true', 'false']).transform((v) => v === 'true')])
    .optional(),
  productIds: z
    .union([
      z
        .string()
        .trim()
        .transform((raw) =>
          raw
            ? raw
                .split(',')
                .map((s) => s.trim())
                .filter(Boolean)
            : undefined,
        ),
      z.array(z.string().trim()),
    ])
    .optional()
    .pipe(z.array(z.string().uuid()).max(100).optional()),
});
export const adminProductsQuery = catalogPagination.extend({
  q: z.string().transform(sanitizeSearchQuery).optional(),
  categoryId: z.string().uuid().optional(),
  studioId: z.string().uuid().optional(),
  status: z.enum(['ALL', 'PUBLISHED', 'DRAFT']).optional(),
  stockFilter: z
    .enum([
      'ALL',
      'IN_STOCK',
      'LOW_STOCK',
      'OUT_OF_STOCK',
      'ORDER_OR_PREORDER',
      'ON_SALE',
      'COLLECTOR',
    ])
    .optional(),
  sort: z.enum(['newest', 'updated', 'stock_asc', 'title_asc']).optional(),
});
export const adminInventoryQuery = catalogPagination.extend({
  q: z.string().transform(sanitizeSearchQuery).optional(),
  categoryId: z.string().uuid().optional(),
  studioId: z.string().uuid().optional(),
  stockFilter: z
    .enum([
      'ALL',
      'IN_STOCK',
      'LOW_STOCK',
      'OUT_OF_STOCK',
      'ORDER',
      'PRE_ORDER',
      'ON_SALE',
      'WAITLIST',
      'INACTIVE',
    ])
    .optional(),
  sort: z.enum(['sku_asc', 'stock_asc', 'stock_desc', 'price_asc', 'price_desc']).optional(),
});
export const bulkProductsSchema = z
  .object({
    productIds: z
      .array(z.string().uuid())
      .min(1)
      .max(100)
      .refine((ids) => new Set(ids).size === ids.length, 'Danh sách sản phẩm bị trùng.'),
    action: z.enum(['PUBLISH', 'UNPUBLISH', 'ADD_TAGS', 'REMOVE_TAGS', 'SET_STUDIO']),
    tagIds: z
      .array(z.string().uuid())
      .min(1)
      .max(10)
      .refine((ids) => new Set(ids).size === ids.length, 'Danh sách Tag bị trùng.')
      .optional(),
    studioId: z.string().uuid().optional(),
  })
  .strict()
  .superRefine((v, ctx) => {
    if ((v.action === 'ADD_TAGS' || v.action === 'REMOVE_TAGS') && !v.tagIds?.length) {
      ctx.addIssue({ code: 'custom', path: ['tagIds'], message: 'Vui lòng chọn ít nhất một Tag.' });
    }
    if (v.action === 'SET_STUDIO' && !v.studioId) {
      ctx.addIssue({ code: 'custom', path: ['studioId'], message: 'Vui lòng chọn Studio.' });
    }
  });
export const reviewModerationSchema = z.object({ isVisible: z.boolean() }).strict();

export const studioSchema = z
  .object({
    slug,
    name: z.string().trim().min(1).max(120),
    sortOrder: int.optional(),
    isActive: z.boolean().optional(),
  })
  .strict();
export const studioPatchSchema = studioSchema
  .partial()
  .refine((v) => Object.keys(v).length > 0, 'Cần thông tin cập nhật');

export const shopPostStatusSchema = z.enum(['DRAFT', 'PUBLISHED', 'ARCHIVED']);
export const adminPostsQuery = catalogPagination.extend({
  status: shopPostStatusSchema.optional(),
  type: shopPostTypeSchema.optional(),
  q: z.string().transform(sanitizeSearchQuery).optional(),
});
export const postTranslationSchema = z
  .object({
    locale: localeSchema,
    title: text,
    excerpt: z
      .string()
      .trim()
      .max(600)
      .nullable()
      .optional()
      .transform((v) => (v === '' ? null : v)),
    bodyMarkdown: z.string().trim().min(1).max(200000),
  })
  .strict();
const postTranslationsArray = z
  .array(postTranslationSchema)
  .min(1)
  .max(2)
  .refine(
    (rows) => new Set(rows.map((r) => r.locale)).size === rows.length,
    'Ngôn ngữ bài viết bị trùng.',
  )
  .refine((rows) => rows.some((r) => r.locale === 'vi'), 'Bài viết bắt buộc có bản tiếng Việt.');
const postFields = z
  .object({
    slug: slug.optional(),
    type: shopPostTypeSchema.optional(),
    status: shopPostStatusSchema.optional(),
    coverImageUrl: cloudinaryUrl.nullable().optional(),
    ctaLabel: z
      .string()
      .trim()
      .max(120)
      .nullable()
      .optional()
      .transform((v) => (v === '' ? null : v)),
    ctaUrl: linkUrl.nullable().optional(),
    voucherId: z.string().uuid().nullable().optional(),
    publishedAt: dateTime.nullable().optional(),
    startsAt: dateTime.nullable().optional(),
    endsAt: dateTime.nullable().optional(),
    translations: postTranslationsArray,
  })
  .strict();
export const postCreateSchema = postFields.superRefine((v, ctx) => {
  if (v.startsAt && v.endsAt && v.endsAt <= v.startsAt) {
    ctx.addIssue({
      code: 'custom',
      path: ['endsAt'],
      message: 'Thời gian kết thúc phải sau thời gian bắt đầu.',
    });
  }
});
export const postPatchSchema = postFields
  .partial()
  .refine((v) => Object.keys(v).length > 0, 'Cần thông tin cập nhật.')
  .superRefine((v, ctx) => {
    if (v.startsAt && v.endsAt && v.endsAt <= v.startsAt) {
      ctx.addIssue({
        code: 'custom',
        path: ['endsAt'],
        message: 'Thời gian kết thúc phải sau thời gian bắt đầu.',
      });
    }
  });
