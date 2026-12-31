import { sanitizeSearchQuery } from '../lib/canonical';
import { z } from 'zod';
import { env } from '../config/env';
import { emailSchema, localeSchema } from './auth.schema';

export const catalogPagination = z.object({
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(24),
});
export const localeQuery = z.object({ locale: localeSchema.default('vi') });
export const productDetailQuery = localeQuery.extend({
  reviewPage: z.coerce.number().int().min(1).max(1000000).default(1),
  reviewLimit: z.coerce.number().int().min(1).max(50).default(20),
});
export const slugParams = z.object({ slug: z.string().min(1).max(200) });
export const variantIdParams = z.object({ variantId: z.string().uuid() });
export const backInStockSchema = z
  .object({ email: emailSchema, locale: localeSchema.default('vi') })
  .strict();
const tagsQuery = z
  .union([z.string(), z.array(z.string())])
  .transform((v) => (Array.isArray(v) ? v : v.split(',')).filter(Boolean))
  .pipe(z.array(z.string().min(1).max(100)).max(10));
const slugsQuery = z
  .union([z.string(), z.array(z.string())])
  .transform((v) => [
    ...new Set((Array.isArray(v) ? v : v.split(',')).map((s) => s.trim()).filter(Boolean)),
  ])
  .pipe(
    z
      .array(
        z
          .string()
          .min(1)
          .max(200)
          .regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/),
      )
      .max(30),
  );
const studioFilterSchema = z
  .string()
  .trim()
  .min(1)
  .max(100)
  .refine(
    (v) =>
      /^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(v) ||
      /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(v),
    'Studio phải là slug hoặc UUID.',
  );
export const certificatesQuery = z.object({
  studio: studioFilterSchema.optional(),
});
export const shopPostTypeSchema = z.enum(['SALE', 'PRE_ORDER', 'RESTOCK', 'NOTICE', 'NEWS']);
export const postsQuery = catalogPagination.extend({
  locale: localeSchema.default('vi'),
  type: shopPostTypeSchema.optional(),
  limit: z.coerce.number().int().min(1).max(50).default(12),
});
export const catalogQuery = catalogPagination
  .extend({
    locale: localeSchema.default('vi'),
    q: z.string().transform(sanitizeSearchQuery).optional(),
    studio: studioFilterSchema.optional(),
    collectorHighlight: z
      .union([z.boolean(), z.enum(['true', 'false']).transform((v) => v === 'true')])
      .optional(),
    category: z.string().max(100).optional(),
    originCountry: z.enum(['CN', 'VN', 'US', 'EU', 'JP', 'KR', 'OTHER']).optional(),
    isOwnBrand: z
      .union([z.boolean(), z.enum(['true', 'false']).transform((v) => v === 'true')])
      .optional(),
    onSale: z
      .union([z.boolean(), z.enum(['true', 'false']).transform((v) => v === 'true')])
      .optional(),
    hasEdgeFinish: z
      .union([z.boolean(), z.enum(['true', 'false']).transform((v) => v === 'true')])
      .optional(),
    system: z.enum(['RWS', 'THOTH', 'MARSEILLE', 'OTHER']).optional(),
    level: z.enum(['BEGINNER', 'INTERMEDIATE', 'COLLECTOR']).optional(),
    tags: tagsQuery.optional(),
    slugs: slugsQuery.optional(),
    publisher: z.string().max(200).optional(),
    author: z.string().max(200).optional(),
    illustrator: z.string().max(200).optional(),
    stockMode: z.enum(['IN_STOCK', 'ORDER', 'PRE_ORDER', 'OUT_OF_STOCK']).optional(),
    minPrice: z.coerce.number().int().min(0).max(2147483647).optional(),
    maxPrice: z.coerce.number().int().min(0).max(2147483647).optional(),
    sort: z
      .enum(['newest', 'bestselling', 'price_asc', 'price_desc', 'collector_order'])
      .default('newest'),
  })
  .refine((v) => v.minPrice === undefined || v.maxPrice === undefined || v.minPrice <= v.maxPrice, {
    path: ['maxPrice'],
    message: 'Giá tối đa phải lớn hơn hoặc bằng giá tối thiểu.',
  });
export const cloudinaryUrl = z
  .string()
  .url()
  .max(2000)
  .refine((v) => {
    try {
      const path = decodeURIComponent(v.split(/[?#]/)[0]!);
      if (path.includes('..') || path.includes('\\')) return false;
      const url = new URL(v);
      return (
        url.protocol === 'https:' &&
        url.hostname === 'res.cloudinary.com' &&
        !url.username &&
        !url.password &&
        !url.port &&
        /^\/[^/]+\/(image|video)\/upload\/.+/.test(url.pathname) &&
        (!env.CLOUDINARY_CLOUD_NAME || url.pathname.startsWith(`/${env.CLOUDINARY_CLOUD_NAME}/`)) &&
        !/\.(svg|html?)(?:$|[?#])/i.test(v)
      );
    } catch {
      return false;
    }
  }, 'URL phải thuộc Cloudinary HTTPS.');
export const reviewSchema = z
  .object({
    rating: z.number().int().min(1).max(5),
    comment: z.string().trim().min(1).max(5000),
    mediaUrls: z
      .unknown()
      .refine(
        (v) => v === undefined || (Array.isArray(v) && v.length <= 5),
        'Tối đa 5 tệp đánh giá',
      )
      .pipe(z.array(cloudinaryUrl).max(5).optional())
      .optional(),
  })
  .strict();
