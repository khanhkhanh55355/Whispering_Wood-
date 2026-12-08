import { z } from 'zod';
import { registerSchema, profileSchema, passwordSchema } from './auth.schema';
import { cloudinaryUrl } from './catalog.schema';
import { localeSchema } from './auth.schema';
export const accountCreateSchema = registerSchema.extend({ role: z.enum(['STAFF', 'ADMIN']).optional() });
export const accountPatchSchema = profileSchema.extend({ email: z.string().trim().email().transform(v => v.toLowerCase()).optional(), role: z.enum(['STAFF', 'ADMIN']).optional(), isSuspended: z.boolean().optional(), password: passwordSchema.optional(), pointsAdjustment: z.number().int().min(-2147483647).max(2147483647).optional(), reason: z.string().trim().min(1).max(1000) }).strict();
export const reasonSchema = z.object({ reason: z.string().trim().min(1).max(1000) }).strict();

export const int = z.number().int().min(0).max(2147483647);
const text = z.string().trim().min(1).max(255);
export const slug = z.string().max(200).regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/);
const httpsUrl = z.string().url().max(2000).refine(v => new URL(v).protocol === 'https:', 'HTTPS required');
const linkUrl = z.string().max(2000).refine(v => (v.startsWith('/') && !v.startsWith('//')) || (z.string().url().safeParse(v).success && new URL(v).protocol === 'https:'), 'Đường dẫn không hợp lệ');
const dateTime = z.union([z.string().datetime({ offset: true }), z.date()]).transform(v => new Date(v));
const date = z.union([z.string().date(), z.date()]).transform(v => new Date(v));
export const translationSchema = z.object({ title: text, shortSummary: z.string().max(2000).nullable().optional(), storyMarkdown: z.string().max(100000).nullable().optional() }).strict();
export const productTranslationSchema = translationSchema.extend({ locale: localeSchema });
export const variantFields = z.object({
  sku: text.refine(v => !/[\r\n\t]/.test(v)), slug, nameVi: text, nameEn: text.nullable().optional(), price: int.min(1),
  salePrice: int.min(1).nullable().optional(), saleStartAt: dateTime.nullable().optional(), saleEndAt: dateTime.nullable().optional(),
  stockQuantity: int.optional(), lowStockThreshold: int.optional(), allowOrder: z.boolean().optional(), isPreOrder: z.boolean().optional(),
  etaText: text.nullable().optional(), etaDate: date.nullable().optional(), isLimited: z.boolean().optional(), cardCount: int.min(1).nullable().optional(),
  cardSizeMm: text.nullable().optional(), paperGsm: text.nullable().optional(), cardFinish: text.nullable().optional(), edgeFinish: text.nullable().optional(), boxType: text.nullable().optional(),
  guidebookType: z.enum(['PRINTED', 'QR_PDF', 'NONE']).optional(), guidebookLang: text.nullable().optional(), warehouseCode: text.optional(), isActive: z.boolean().optional(), sortOrder: int.optional(),
}).strict();
export function validateVariant(v: z.infer<typeof variantFields>) {
  if ((v.allowOrder || v.isPreOrder) && !v.etaText) throw new z.ZodError([{ code: 'custom', path: ['etaText'], message: 'Hàng Order/Pre-order phải có ETA.' }]);
  if (v.salePrice != null && v.salePrice >= v.price) throw new z.ZodError([{ code: 'custom', path: ['salePrice'], message: 'Giá sale phải thấp hơn giá gốc.' }]);
  if (v.saleStartAt && v.saleEndAt && v.saleStartAt >= v.saleEndAt) throw new z.ZodError([{ code: 'custom', path: ['saleEndAt'], message: 'Thời gian kết thúc không hợp lệ.' }]);
}
export const variantCreateSchema = variantFields.superRefine((v, ctx) => { try { validateVariant(v); } catch (e) { if (e instanceof z.ZodError) e.issues.forEach(i => ctx.addIssue(i)); else throw e; } });
export const variantPatchSchema = variantFields.omit({ stockQuantity: true }).partial();
export const mediaSchema = z.object({ mediaType: z.enum(['IMAGE', 'VIDEO']), url: cloudinaryUrl, publicId: text, role: z.enum(['COVER', 'SAMPLE_CARD', 'FLIP_VIDEO', 'GALLERY']).optional(), sortOrder: int.optional(), variantId: z.string().uuid().nullable().optional() }).strict();
export const productFields = z.object({
  categoryId: z.string().uuid(), slug, titleEn: text, titleVi: text, originCountry: z.enum(['CN', 'VN', 'US', 'EU', 'JP', 'KR', 'OTHER']).optional(),
  isOwnBrand: z.boolean().optional(), tarotSystem: z.enum(['RWS', 'THOTH', 'MARSEILLE', 'OTHER']).optional(), skillLevel: z.enum(['BEGINNER', 'INTERMEDIATE', 'COLLECTOR']).optional(),
  publisher: text.nullable().optional(), author: text.nullable().optional(), illustrator: text.nullable().optional(), freeGuidebookUrl: httpsUrl.nullable().optional(), isPublished: z.boolean().optional(),
}).strict();
export const productCreateSchema = productFields.extend({ variants: z.array(variantCreateSchema).max(100).optional(), translations: z.array(productTranslationSchema).max(4).optional(), media: z.array(mediaSchema).max(100).optional(), tagIds: z.array(z.string().uuid()).max(50).optional() });
export const productPatchSchema = productFields.partial();
export const replaceMediaSchema = z.object({ media: z.array(mediaSchema).max(100) }).strict();
export const replaceTagsSchema = z.object({ tagIds: z.array(z.string().uuid()).max(50) }).strict();
export const productVariantParams = z.object({ id: z.string().uuid(), variantId: z.string().uuid() });
export const translationParams = z.object({ id: z.string().uuid(), locale: localeSchema });
export const tagSchema = z.object({ slug, nameVi: text, nameEn: text.nullable().optional(), nameZh: text.nullable().optional(), nameKo: text.nullable().optional() }).strict();
export const tagPatchSchema = tagSchema.partial();
export const categorySchema = z.object({ code: z.enum(['TAROT', 'ORACLE', 'LENORMAND', 'ACCESSORY', 'OTHER']), slug, sortOrder: int.optional() }).strict();
export const categoryPatchSchema = categorySchema.omit({ code: true }).partial();
export const comboItemSchema = z.object({ variantId: z.string().uuid(), quantity: int.min(1) }).strict();
export const comboFields = z.object({ slug, titleVi: text, titleEn: text.nullable().optional(), description: z.string().max(10000).nullable().optional(), comboPrice: int.min(1), coverUrl: cloudinaryUrl.nullable().optional(), isPublished: z.boolean().optional() }).strict();
export const comboCreateSchema = comboFields.extend({ items: z.array(comboItemSchema).min(1).max(100) }).refine(v => new Set(v.items.map(i => i.variantId)).size === v.items.length, { path: ['items'], message: 'Biến thể bị trùng.' });
export const comboPatchSchema = comboFields.partial().extend({ items: z.array(comboItemSchema).min(1).max(100).optional() }).refine(v => !v.items || new Set(v.items.map(i => i.variantId)).size === v.items.length, { path: ['items'], message: 'Biến thể bị trùng.' });
export const bannerSchema = z.object({ title: text, imageUrl: cloudinaryUrl, mobileUrl: cloudinaryUrl.nullable().optional(), linkUrl: linkUrl.nullable().optional(), sortOrder: int.optional(), isActive: z.boolean().optional() }).strict();
export const bannerPatchSchema = bannerSchema.partial();
export const policySchema = z.object({ translations: z.array(z.object({ locale: localeSchema, title: text, bodyMarkdown: z.string().max(200000) }).strict()).min(1).max(4) }).strict().refine(v => new Set(v.translations.map(t => t.locale)).size === v.translations.length, 'Ngôn ngữ bị trùng.');
const offerFields = z.object({ discountType: z.enum(['PERCENT', 'FIXED']), discountValue: int.min(1), maxDiscount: int.min(1).nullable().optional(), minOrderValue: int });
function offerRules(v: z.infer<typeof offerFields>, ctx: z.RefinementCtx) {
  if (v.discountType === 'PERCENT' && (v.discountValue > 100 || !v.maxDiscount)) ctx.addIssue({ code: 'custom', path: ['discountValue'], message: 'Phần trăm phải từ 1–100 và có maxDiscount.' });
}
export const birthdayOfferSchema = offerFields.extend({ daysBefore: z.number().int().min(0).max(366), daysAfter: z.number().int().min(0).max(366) }).strict().superRefine(offerRules);
export const voucherFields = offerFields.extend({
  code: text, minOrderValue: int.optional(), scope: z.enum(['ALL', 'CATEGORY', 'PRODUCT']).optional(), scopeTargetIds: z.array(z.string().uuid()).min(1).max(1000).nullable().optional(),
  excludeSaleItems: z.literal(true).optional(), usageLimit: int.min(1).nullable().optional(), perUserLimit: int.min(1).optional(), startAt: dateTime, endAt: dateTime, isActive: z.boolean().optional(),
}).strict();
export function validateVoucher(v: z.infer<typeof voucherFields>) {
  const parsed = offerFields.superRefine(offerRules).safeParse({ ...v, minOrderValue: v.minOrderValue ?? 0 });
  if (!parsed.success) throw parsed.error;
  if (v.endAt <= v.startAt) throw new z.ZodError([{ code: 'custom', path: ['endAt'], message: 'Ngày kết thúc phải sau ngày bắt đầu.' }]);
  if (v.scope && v.scope !== 'ALL' && !v.scopeTargetIds?.length) throw new z.ZodError([{ code: 'custom', path: ['scopeTargetIds'], message: 'Phải chọn phạm vi áp dụng.' }]);
}
export const voucherCreateSchema = voucherFields.superRefine((v, ctx) => { try { validateVoucher(v); } catch (e) { if (e instanceof z.ZodError) e.issues.forEach(i => ctx.addIssue(i)); else throw e; } });
export const voucherPatchSchema = voucherFields.partial();
export const settingsSchema = z.object({
  reservationMinutes: z.number().int().min(5).max(20).optional(), isMaintenanceMode: z.boolean().optional(), maintenanceMessage: z.string().max(2000).nullable().optional(),
  holidayDates: z.array(z.string().date()).max(366).nullable().optional(), shopBirthdayMonth: z.number().int().min(1).max(12).optional(), shopBirthdayDay: z.number().int().min(1).max(31).optional(),
  birthdayUserOffer: birthdayOfferSchema.nullable().optional(), birthdayShopOffer: birthdayOfferSchema.nullable().optional(), messengerPageUrl: httpsUrl.nullable().optional(), b2bHotline: text.nullable().optional(),
  maxOrderDiscountPercent: z.number().int().min(0).max(99).nullable().optional(),
}).strict();
export const inventoryAdjustSchema = z.object({ variantId: z.string().uuid(), delta: z.number().int().min(-2147483647).max(2147483647).refine(v => v !== 0), reason: z.string().trim().min(1).max(1000) }).strict();
export const importQuerySchema = z.object({ dryRun: z.enum(['true', 'false']).default('true').transform(v => v === 'true') });
export const exportQuerySchema = z.object({ format: z.enum(['xlsx', 'csv']).default('xlsx') });
export const reviewModerationSchema = z.object({ isVisible: z.boolean() }).strict();
