import { z } from 'zod';
import { emailSchema, localeSchema, passwordSchema, phoneSchema } from './auth.schema';

const text = z.string().trim().min(1).max(255);
const voucherCodeText = z
  .string()
  .trim()
  .min(1)
  .max(64)
  .regex(/^[A-Za-z0-9_-]+$/, 'Mã giảm giá chỉ gồm chữ, số, dấu gạch ngang hoặc gạch dưới.');
const positiveInt = z.number().int().min(1).max(2147483647);
// Zod 3 checks array.max after validating every element; reject size before allocating element errors.
const boundedArray = <T extends z.ZodTypeAny>(item: T, max: number, min = 0) =>
  z
    .unknown()
    .refine((value) => Array.isArray(value) && value.length <= max, {
      message: `Cần danh sách tối đa ${max} mục.`,
    })
    .pipe(z.array(item).min(min).max(max));
export const cartItemSchema = z
  .object({
    variantId: z.string().uuid().optional(),
    comboId: z.string().uuid().optional(),
    quantity: positiveInt.max(1000),
    previousUnitPrice: z.number().int().nonnegative().optional(),
  })
  .refine((v) => Boolean(v.variantId) !== Boolean(v.comboId), {
    message: 'Chọn đúng một biến thể hoặc combo.',
  });
export const basketSchema = z.object({
  items: boundedArray(cartItemSchema, 100, 1),
  shippingMethod: z.enum(['SPX_STANDARD', 'EXPRESS_HCM']).default('SPX_STANDARD'),
  voucherCode: voucherCodeText.optional(),
  voucherCodes: boundedArray(voucherCodeText, 2).optional(),
  redeemPoints: z.number().int().min(0).max(2147483647).default(0),
  locale: localeSchema.default('vi'),
});
export const checkoutSchema = basketSchema
  .extend({
    customerName: text.optional(),
    customerPhone: phoneSchema.optional(),
    customerEmail: emailSchema.optional(),
    province: text.optional(),
    district: text.optional(),
    ward: text.optional(),
    street: text.optional(),
    customerNote: z.string().trim().max(2000).optional(),
    extraContact: text.optional(),
    acceptedPolicy: z.literal(true),
    addressId: z.string().uuid().optional(),
    saveAddress: z.boolean().default(false),
    replaceAddressId: z.string().uuid().optional(),
  })
  .superRefine((v, ctx) => {
    if (!v.addressId)
      for (const key of [
        'customerName',
        'customerPhone',
        'province',
        'district',
        'ward',
        'street',
      ] as const) {
        if (!v[key])
          ctx.addIssue({ code: 'custom', path: [key], message: 'Thông tin giao nhận bắt buộc.' });
      }
  });
export type BasketInput = z.infer<typeof basketSchema>;
export type CheckoutInput = z.infer<typeof checkoutSchema>;
export const orderCodeParams = z.object({ orderCode: text });
export const lookupSchema = z.object({ orderCode: text, contact: text }).strict();
export const guestAccessSchema = z.object({
  contact: text.optional(),
  guestOrderToken: z.string().max(4096).optional(),
});
export const claimAccountSchema = z
  .object({ password: passwordSchema, guestOrderToken: z.string().min(1).max(4096).optional() })
  .strict();
export const cartWriteSchema = z.object({ items: boundedArray(cartItemSchema, 100) }).strict();
export const cartPatchSchema = z
  .object({ id: z.string().uuid(), quantity: positiveInt.max(1000) })
  .strict();
export const cartDeleteSchema = z.object({ id: z.string().uuid().optional() }).strict();
export const sepayWebhookSchema = z
  .object({
    id: z.number().int().positive().safe(),
    gateway: z.string().max(100),
    accountNumber: z.string().max(100),
    code: z.string().max(255).nullable().optional(),
    content: z.string().max(10000),
    transferType: z.enum(['in', 'out']),
    transferAmount: positiveInt,
    transactionDate: z.string().regex(/^\d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2}$/),
  })
  .passthrough();
export type SepayPayload = z.infer<typeof sepayWebhookSchema>;
export const manualMatchSchema = z
  .object({
    unmatchedPaymentId: z.string().uuid().optional(),
    unmatchedPaymentIds: z
      .array(z.string().uuid())
      .min(1)
      .max(100)
      .refine((ids) => new Set(ids).size === ids.length)
      .optional(),
    orderCode: text,
    reason: z.string().trim().min(1).max(1000),
  })
  .strict()
  .refine(
    (v) => Boolean(v.unmatchedPaymentId) !== Boolean(v.unmatchedPaymentIds),
    'Chọn một giao dịch hoặc danh sách giao dịch.',
  );
export const refundSchema = z
  .object({
    amount: positiveInt,
    refundReferenceId: text,
    restoreVoucher: z.boolean().default(false),
    reason: z.string().trim().min(1).max(1000),
  })
  .strict();
