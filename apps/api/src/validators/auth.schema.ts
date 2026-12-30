import { z } from 'zod';
export const emailSchema = z
  .string()
  .trim()
  .email()
  .max(254)
  .transform((v) => v.toLowerCase());
export const passwordSchema = z
  .string()
  .min(8)
  .max(72)
  .regex(/[A-Z]/)
  .regex(/[a-z]/)
  .regex(/[0-9]/)
  .refine((v) => Buffer.byteLength(v, 'utf8') <= 72, 'Mật khẩu tối đa 72 byte UTF8');
export const phoneSchema = z
  .string()
  .trim()
  .regex(/^0[35789][0-9]{8}$/);
export const localeSchema = z.enum(['vi', 'en', 'zh', 'ko']);
const text = z.string().trim().min(1).max(255);
const MIN_BIRTHDAY = new Date('1900-01-01T00:00:00.000Z');
const birthday = z
  .string()
  .date()
  .transform((v) => new Date(v))
  .refine((v) => v >= MIN_BIRTHDAY && v <= new Date(), 'Ngày sinh không hợp lệ');
export const registerSchema = z
  .object({
    email: emailSchema,
    password: passwordSchema,
    fullName: text,
    phone: phoneSchema.optional(),
    birthday: birthday.optional(),
    preferredLocale: localeSchema.optional(),
  })
  .strict();
export const totpCodeSchema = z
  .string()
  .trim()
  .regex(/^\d{6}$/, 'Mã xác thực gồm 6 chữ số.');
export const recoveryCodeSchema = z
  .string()
  .trim()
  .regex(
    /^[2-9A-HJ-NP-Za-hj-np-z]{4}[-\s]?[2-9A-HJ-NP-Za-hj-np-z]{4}$/,
    'Mã khôi phục 2FA không đúng định dạng.',
  );
export const loginSchema = z
  .object({
    email: emailSchema,
    password: z.string().min(1).max(72),
  })
  .strict();
export const adminLoginSchema = z
  .object({
    email: emailSchema,
    password: z.string().min(1).max(72),
    totpCode: totpCodeSchema.optional(),
    recoveryCode: recoveryCodeSchema.optional(),
  })
  .strict();
export const totpConfirmSchema = z.object({ code: totpCodeSchema }).strict();
export const totpDisableSchema = z
  .object({ currentPassword: z.string().min(1).max(72), code: totpCodeSchema })
  .strict();
export const googleSchema = z.object({ idToken: z.string().min(1).max(10000) }).strict();
export const emailRequestSchema = z.object({ email: emailSchema }).strict();
export const tokenSchema = z.object({ token: z.string().min(32).max(256) }).strict();
export const resetSchema = tokenSchema.extend({ password: passwordSchema });
export const changePasswordSchema = z
  .object({ currentPassword: z.string().min(1).max(72), password: passwordSchema })
  .strict();
export const profileSchema = z
  .object({
    fullName: text.optional(),
    phone: phoneSchema.nullable().optional(),
    birthday: birthday.nullable().optional(),
    preferredLocale: localeSchema.optional(),
  })
  .strict();
export const deleteAccountSchema = z
  .object({
    password: z.string().min(1).max(72).optional(),
    googleIdToken: z.string().min(1).max(10000).optional(),
  })
  .strict()
  .refine(
    (v) => Boolean(v.password) !== Boolean(v.googleIdToken),
    'Cần xác thực bằng mật khẩu hoặc Google.',
  );
export const addressSchema = z
  .object({
    fullName: text,
    phone: phoneSchema,
    province: text,
    district: text,
    ward: text,
    street: text,
    isDefault: z.boolean().optional(),
    replaceAddressId: z.string().uuid().optional(),
  })
  .strict();
export const addressPatchSchema = addressSchema.omit({ replaceAddressId: true }).partial();
export const idParams = z.object({ id: z.string().uuid() });
export const paginationSchema = z.object({
  page: z.coerce.number().int().positive().default(1),
  limit: z.coerce.number().int().min(1).max(100).default(24),
  status: z
    .enum([
      'PENDING_PAYMENT',
      'PENDING_RECONCILE',
      'PAID',
      'CONFIRMED',
      'WAITING_RESTOCK',
      'PACKING',
      'SHIPPING',
      'COMPLETED',
      'CANCELLED_EXPIRED',
      'CANCELLED_BY_USER',
      'CANCELLED_BY_ADMIN',
      'REFUNDED',
    ])
    .optional(),
});
export const wishlistBodySchema = z.object({ productId: z.string().uuid() }).strict();
export const wishlistQuerySchema = z.object({ locale: localeSchema.default('vi') });
