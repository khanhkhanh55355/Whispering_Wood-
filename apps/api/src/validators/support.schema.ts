import { z } from 'zod';
import { emailSchema } from './auth.schema';
import { cloudinaryUrl } from './catalog.schema';
const text = z.string().trim().min(1).max(255);
export const sessionSchema = z
  .object({ contextProductId: z.string().uuid().optional(), guestContact: emailSchema.optional() })
  .strict();
const attachments = z
  .unknown()
  .refine((v) => v === undefined || (Array.isArray(v) && v.length <= 5), 'Tối đa 5 tệp đính kèm')
  .pipe(z.array(cloudinaryUrl).max(5).optional())
  .optional();
export const messageFields = { body: z.string().trim().min(1).max(5000), attachments };
export const messageSchema = z.object(messageFields).strict();
export const ticketAccessFields = {
  contact: text.optional(),
  guestOrderToken: z.string().max(4096).optional(),
};
export const ticketSchema = z
  .object({ ...messageFields, ...ticketAccessFields, orderCode: text, subject: text })
  .strict();
export const ticketMessageSchema = z.object({ ...messageFields, ...ticketAccessFields }).strict();
export const ticketAccessSchema = z.object(ticketAccessFields).strict();
export const messageQuerySchema = z.object({
  limit: z.coerce.number().int().min(1).max(100).default(100),
  before: z.string().uuid().optional(),
});
export const ticketCodeParams = z.object({ ticketCode: text });
export const conversationParams = z.object({ id: z.string().uuid() });
export const inboxQuerySchema = z.object({
  page: z.coerce.number().int().positive().default(1),
  limit: z.coerce.number().int().min(1).max(100).default(24),
  type: z.enum(['LIVE_CHAT', 'ORDER_TICKET']).optional(),
  status: z.enum(['OPEN', 'IN_PROGRESS', 'RESOLVED', 'CLOSED']).optional(),
  q: z.string().trim().max(255).optional(),
});
export const conversationPatchSchema = z
  .object({
    status: z.enum(['OPEN', 'IN_PROGRESS', 'RESOLVED', 'CLOSED']).optional(),
    assignedStaffId: z.string().uuid().nullable().optional(),
  })
  .strict()
  .refine((v) => Object.keys(v).length > 0, 'Cần thông tin cập nhật');
export const mediaSignSchema = z
  .object({
    mimeType: z.enum(['image/jpeg', 'image/png', 'image/webp', 'video/mp4', 'video/webm']),
    sizeBytes: z.number().int().positive().max(2147483647),
    conversationId: z.string().uuid().optional(),
    purpose: z.enum(['ticket', 'review']).default('ticket'),
    productId: z.string().uuid().optional(),
    ...ticketAccessFields,
  })
  .strict()
  .refine((v) => v.sizeBytes <= (v.mimeType.startsWith('video/') ? 50 : 10) * 1024 * 1024, {
    path: ['sizeBytes'],
    message: 'Ảnh tối đa 10 MB; video tối đa 50 MB.',
  });
