import { z } from 'zod';
import dotenv from 'dotenv';

dotenv.config();

export const envSchema = z
  .object({
    NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
    PORT: z.coerce.number().int().positive().default(4000),
    CORS_ORIGIN: z.string().default('http://localhost:3000'),
    CLIENT_IP_SOURCE: z.enum(['socket', 'railway']).default('socket'),
    DATABASE_URL: z.string().min(1, 'DATABASE_URL is required'),
    TEST_DATABASE_URL: z.string().optional(),
    JWT_ACCESS_SECRET: z.string().min(16, 'JWT_ACCESS_SECRET must be at least 16 characters'),
    JWT_ACCESS_EXPIRES_IN: z.string().default('7d'),
    SEPAY_WEBHOOK_SECRET: z.string().default('dev-sepay-secret'),
    SEPAY_BANK_CODE: z.string().default('MBBank'),
    SEPAY_ACCOUNT_NUMBER: z.string().default(''),
    SEPAY_ACCOUNT_NAME: z.string().default('WHISPERING WOODS'),
    CLOUDINARY_CLOUD_NAME: z.string().optional(),
    CLOUDINARY_API_KEY: z.string().optional(),
    CLOUDINARY_API_SECRET: z.string().optional(),
    CLOUDINARY_UPLOAD_PRESET: z.string().optional(),
    RESEND_API_KEY: z.string().optional(),
    RESEND_FROM_EMAIL: z.string().default('noreply@whisperingwoods.vn'),
    GOOGLE_CLIENT_ID: z.string().optional(),
  })
  .superRefine((v, ctx) => {
    if (v.NODE_ENV !== 'production') return;
    if (
      v.SEPAY_WEBHOOK_SECRET.length < 24 ||
      v.SEPAY_WEBHOOK_SECRET === 'dev-sepay-secret' ||
      v.SEPAY_WEBHOOK_SECRET.startsWith('change-me')
    )
      ctx.addIssue({
        code: 'custom',
        path: ['SEPAY_WEBHOOK_SECRET'],
        message: 'Production requires a strong dedicated SEPay webhook key.',
      });
    if (!/^\d+$/.test(v.SEPAY_ACCOUNT_NUMBER) || /^0+$/.test(v.SEPAY_ACCOUNT_NUMBER))
      ctx.addIssue({
        code: 'custom',
        path: ['SEPAY_ACCOUNT_NUMBER'],
        message: 'Production receiving account must be configured.',
      });
    if (!v.SEPAY_BANK_CODE.trim())
      ctx.addIssue({
        code: 'custom',
        path: ['SEPAY_BANK_CODE'],
        message: 'Production bank code must be configured.',
      });
    if (v.JWT_ACCESS_SECRET.length < 32 || v.JWT_ACCESS_SECRET.startsWith('change-me'))
      ctx.addIssue({
        code: 'custom',
        path: ['JWT_ACCESS_SECRET'],
        message: 'Production requires a strong dedicated JWT secret.',
      });
  });

const parsed = envSchema.safeParse(process.env);
if (!parsed.success) {
  console.error('Invalid environment variables:', parsed.error.flatten().fieldErrors);
  process.exit(1);
}

export const env = parsed.data;
