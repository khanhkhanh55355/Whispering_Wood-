import { z } from 'zod';
import {
  addressSchema,
  addressPatchSchema,
  phoneSchema,
  profileSchema,
  paginationSchema,
} from './auth.schema';
export const staffOrderQuery = paginationSchema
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
export const bulkConfirmSchema = z
  .object({ orderIds: z.array(z.string().uuid()).min(1).max(50) })
  .strict();
export const staffInventoryQuery = z.object({
  page: z.coerce.number().int().positive().default(1),
  limit: z.coerce.number().int().min(1).max(100).default(24),
  q: z.string().trim().max(255).optional(),
  stockMode: z.enum(['IN_STOCK', 'ORDER', 'PRE_ORDER', 'OUT_OF_STOCK']).optional(),
});
export const staffProductQuery = z.object({
  page: z.coerce.number().int().positive().default(1),
  limit: z.coerce.number().int().min(1).max(100).default(24),
  q: z.string().trim().max(255).optional(),
  category: z.string().trim().max(100).optional(),
  isPublished: z
    .union([z.boolean(), z.enum(['true', 'false']).transform((v) => v === 'true')])
    .optional(),
});
const text = z.string().trim().min(1).max(255);
const todayVn = () =>
  new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Ho_Chi_Minh' }).format(new Date());
export const shippingInfoSchema = z
  .object({
    customerName: text.optional(),
    customerPhone: phoneSchema.optional(),
    province: text.optional(),
    district: text.optional(),
    ward: text.optional(),
    street: text.optional(),
    shippingMethod: z.enum(['SPX_STANDARD', 'EXPRESS_HCM']).optional(),
    reason: z.string().trim().min(1).max(1000),
  })
  .strict()
  .refine(
    (v) => Object.entries(v).some(([key, value]) => key !== 'reason' && value !== undefined),
    { message: 'Cần cập nhật ít nhất một thông tin giao nhận.' },
  );
export const trackingSchema = z
  .object({ trackingCode: z.string().trim().min(1).max(100) })
  .strict();
export const etaSchema = z
  .object({
    expectedEtaDate: z
      .string()
      .date()
      .refine((v) => v >= todayVn(), 'Ngày giao dự kiến không được ở quá khứ.')
      .transform((v) => new Date(v)),
    expectedEtaText: text,
    reason: z.string().trim().min(1).max(1000),
  })
  .strict();
export const customerPatchSchema = profileSchema
  .omit({ preferredLocale: true })
  .extend({
    address: addressSchema.optional(),
    addressId: z.string().uuid().optional(),
    addressPatch: addressPatchSchema.optional(),
    reason: z.string().trim().min(1).max(1000),
  })
  .strict()
  .superRefine((v, ctx) => {
    if (v.addressPatch && !v.addressId)
      ctx.addIssue({ code: 'custom', path: ['addressId'], message: 'Chọn địa chỉ cần sửa' });
    if (v.address && v.addressPatch)
      ctx.addIssue({ code: 'custom', path: ['address'], message: 'Chỉ thêm hoặc sửa một địa chỉ' });
  });
