import { z } from 'zod';
import { emailSchema, localeSchema } from './auth.schema';

export const catalogPagination = z.object({
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(24),
});
export const localeQuery = z.object({ locale: localeSchema.default('vi') });
export const slugParams = z.object({ slug: z.string().min(1).max(200) });
export const variantIdParams = z.object({ variantId: z.string().uuid() });
export const backInStockSchema = z
  .object({ email: emailSchema, locale: localeSchema.default('vi') })
  .strict();
const tagsQuery = z
  .union([z.string(), z.array(z.string())])
  .transform((v) => (Array.isArray(v) ? v : v.split(',')).filter(Boolean));
export const catalogQuery = catalogPagination
  .extend({
    locale: localeSchema.default('vi'),
    q: z.string().trim().max(200).optional(),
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
    publisher: z.string().max(200).optional(),
    author: z.string().max(200).optional(),
    illustrator: z.string().max(200).optional(),
    stockMode: z.enum(['IN_STOCK', 'ORDER', 'PRE_ORDER', 'OUT_OF_STOCK']).optional(),
    minPrice: z.coerce.number().int().min(0).max(2147483647).optional(),
    maxPrice: z.coerce.number().int().min(0).max(2147483647).optional(),
    sort: z.enum(['newest', 'bestselling', 'price_asc', 'price_desc']).default('newest'),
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
    const url = new URL(v);
    return url.protocol === 'https:' && url.hostname === 'res.cloudinary.com';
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
