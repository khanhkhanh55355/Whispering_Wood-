import { z } from 'zod';
import { addressSchema, addressPatchSchema, phoneSchema, profileSchema, paginationSchema } from './auth.schema';
export const staffOrderQuery = paginationSchema.extend({ q: z.string().trim().max(255).optional() });
export const staffInventoryQuery = z.object({ page: z.coerce.number().int().positive().default(1), limit: z.coerce.number().int().min(1).max(100).default(24), q: z.string().trim().max(255).optional() });
export const staffProductQuery = z.object({
  page: z.coerce.number().int().positive().default(1),
  limit: z.coerce.number().int().min(1).max(100).default(24),
  q: z.string().trim().max(255).optional(),
  category: z.string().trim().max(100).optional(),
  isPublished: z.enum(['true', 'false']).transform(v => v === 'true').optional(),
});
const text = z.string().trim().min(1).max(255);
export const shippingInfoSchema = z.object({ customerName: text.optional(), customerPhone: phoneSchema.optional(), province: text.optional(), district: text.optional(), ward: text.optional(), street: text.optional(), shippingMethod: z.enum(['SPX_STANDARD', 'EXPRESS_HCM']).optional(), reason: z.string().trim().min(1).max(1000) }).strict();
export const trackingSchema = z.object({ trackingCode: z.string().trim().min(1).max(100) }).strict();
export const etaSchema = z.object({ expectedEtaDate: z.string().date().transform(v => new Date(v)), expectedEtaText: text, reason: z.string().trim().min(1).max(1000) }).strict();
export const customerPatchSchema = profileSchema.omit({ preferredLocale: true }).extend({ address: addressSchema.optional(), addressId: z.string().uuid().optional(), addressPatch: addressPatchSchema.optional(), reason: z.string().trim().min(1).max(1000) }).strict().superRefine((v, ctx) => { if (v.addressPatch && !v.addressId) ctx.addIssue({ code: 'custom', path: ['addressId'], message: 'Chọn địa chỉ cần sửa' }); if (v.address && v.addressPatch) ctx.addIssue({ code: 'custom', path: ['address'], message: 'Chỉ thêm hoặc sửa một địa chỉ' }); });
