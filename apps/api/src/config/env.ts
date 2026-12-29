import { z } from 'zod';
import dotenv from 'dotenv';

dotenv.config();

export const envSchema = z
  .object({
    NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
    PORT: z.coerce.number().int().positive().default(4000),
    CORS_ORIGIN: z.string().default('http://localhost:3000'),
    ADMIN_ORIGIN: z.string().optional(),
    CLIENT_IP_SOURCE: z.enum(['socket', 'railway', 'proxy', 'cloudflare']).default('socket'),
    ENFORCE_STAFF_TOTP: z.enum(['true', 'false']).optional(),
    COOKIE_DOMAIN: z
      .string()
      .regex(/^\.?[a-z0-9]+(?:[.-][a-z0-9]+)*$/i)
      .optional(),
    TURNSTILE_SECRET_KEY: z.string().min(1).optional(),
    ORIGIN_VERIFY_SECRET: z.string().min(1).optional(),
    ALLOW_UNVERIFIED_ORIGIN: z.enum(['true', 'false']).optional(),
    DATABASE_URL: z.string().min(1, 'DATABASE_URL is required'),
    TEST_DATABASE_URL: z.string().optional(),
    JWT_ACCESS_SECRET: z.string().min(16, 'JWT_ACCESS_SECRET must be at least 16 characters'),
    TOTP_ENCRYPTION_KEY: z.string().min(1).optional(),
    JWT_ACCESS_EXPIRES_IN: z
      .string()
      .regex(/^\d+[smhd]$/)
      .default('7d'),
    SEPAY_WEBHOOK_SECRET: z.string().default('dev-sepay-secret'),
    JWT_STAFF_EXPIRES_IN: z
      .string()
      .regex(/^\d+[smhd]$/)
      .default('12h'),
    SEPAY_BANK_CODE: z.string().default('MBBank'),
    SEPAY_ACCOUNT_NUMBER: z.string().default(''),
    SEPAY_ACCOUNT_NAME: z.string().default('WHISPERING WOODS'),
    CLOUDINARY_CLOUD_NAME: z.string().optional(),
    CLOUDINARY_API_KEY: z.string().optional(),
    CLOUDINARY_API_SECRET: z.string().optional(),
    CLOUDINARY_UPLOAD_PRESET: z.string().optional(),
    RESEND_API_KEY: z.string().optional(),
    BACK_IN_STOCK_DAILY_LIMIT: z.coerce.number().int().min(0).max(10000).default(300),
    RESEND_FROM_EMAIL: z.string().default('noreply@whisperingwoods.vn'),
    GOOGLE_CLIENT_ID: z.string().optional(),
  })
  .superRefine((v, ctx) => {
    if (v.NODE_ENV !== 'production') return;
    const issue = (path: string, message: string) =>
      ctx.addIssue({ code: 'custom', path: [path], message });
    if (
      !v.CORS_ORIGIN.split(',').every((origin) => {
        try {
          const url = new URL(origin.trim());
          return url.protocol === 'https:' && url.origin === origin.trim();
        } catch {
          return false;
        }
      })
    )
      issue('CORS_ORIGIN', 'Production requires explicit HTTPS origins.');
    if (
      v.ADMIN_ORIGIN &&
      !v.ADMIN_ORIGIN.split(',')
        .map((origin) => origin.trim())
        .filter(Boolean)
        .every((origin) => {
          try {
            const url = new URL(origin);
            return url.protocol === 'https:' && url.origin === origin;
          } catch {
            return false;
          }
        })
    )
      issue('ADMIN_ORIGIN', 'Production ADMIN_ORIGIN requires explicit HTTPS origins.');
    try {
      const database = new URL(v.DATABASE_URL);
      if (
        !['postgres:', 'postgresql:'].includes(database.protocol) ||
        !['require', 'verify-ca', 'verify-full'].includes(
          database.searchParams.get('sslmode') ?? '',
        )
      )
        issue('DATABASE_URL', 'Production database requires SSL.');
    } catch {
      issue('DATABASE_URL', 'Invalid database URL.');
    }
    if (!v.TURNSTILE_SECRET_KEY) issue('TURNSTILE_SECRET_KEY', 'Production requires Turnstile.');
    if (!v.CLOUDINARY_CLOUD_NAME)
      issue('CLOUDINARY_CLOUD_NAME', 'Production requires Cloudinary cloud name.');
    if (!v.CLOUDINARY_API_KEY)
      issue('CLOUDINARY_API_KEY', 'Production requires Cloudinary API key.');
    if (!v.CLOUDINARY_API_SECRET)
      issue('CLOUDINARY_API_SECRET', 'Production requires Cloudinary API secret.');
    if (!v.CLOUDINARY_UPLOAD_PRESET)
      issue('CLOUDINARY_UPLOAD_PRESET', 'Production requires a restricted signed upload preset.');
    if (v.ORIGIN_VERIFY_SECRET) {
      if (
        v.ORIGIN_VERIFY_SECRET.length < 32 ||
        v.ORIGIN_VERIFY_SECRET.startsWith('change-me') ||
        v.ORIGIN_VERIFY_SECRET.startsWith('replace-with') ||
        v.ORIGIN_VERIFY_SECRET.startsWith('dev-')
      )
        issue(
          'ORIGIN_VERIFY_SECRET',
          'Production requires a dedicated origin verify secret of at least 32 characters.',
        );
    } else if (v.ALLOW_UNVERIFIED_ORIGIN !== 'true') {
      issue(
        'ORIGIN_VERIFY_SECRET',
        'Production requires ORIGIN_VERIFY_SECRET (or explicit ALLOW_UNVERIFIED_ORIGIN=true on staging only).',
      );
    }
    if (
      v.SEPAY_WEBHOOK_SECRET.length < 32 ||
      v.SEPAY_WEBHOOK_SECRET === 'dev-sepay-secret' ||
      v.SEPAY_WEBHOOK_SECRET.startsWith('change-me')
    )
      ctx.addIssue({
        code: 'custom',
        path: ['SEPAY_WEBHOOK_SECRET'],
        message: 'Production requires a dedicated SEPay webhook key of at least 32 characters.',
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
    if (v.CLIENT_IP_SOURCE === 'cloudflare' && !v.ORIGIN_VERIFY_SECRET) {
      issue(
        'ORIGIN_VERIFY_SECRET',
        'Production with CLIENT_IP_SOURCE=cloudflare requires ORIGIN_VERIFY_SECRET to prevent IP spoofing.',
      );
    }
    if (
      !v.TOTP_ENCRYPTION_KEY ||
      v.TOTP_ENCRYPTION_KEY.length < 32 ||
      v.TOTP_ENCRYPTION_KEY.startsWith('change-me') ||
      v.TOTP_ENCRYPTION_KEY.startsWith('replace-with') ||
      v.TOTP_ENCRYPTION_KEY.startsWith('dev-') ||
      v.TOTP_ENCRYPTION_KEY === v.JWT_ACCESS_SECRET
    )
      ctx.addIssue({
        code: 'custom',
        path: ['TOTP_ENCRYPTION_KEY'],
        message:
          'Production requires a dedicated TOTP_ENCRYPTION_KEY (>= 32 chars and distinct from JWT_ACCESS_SECRET).',
      });
  });

const parsed = envSchema.safeParse(process.env);
if (!parsed.success) {
  console.error('Invalid environment variables:', parsed.error.flatten().fieldErrors);
  process.exit(1);
}

export const env = parsed.data;

export function isStaffTotpEnforced(): boolean {
  if (env.ENFORCE_STAFF_TOTP === 'true') return true;
  if (env.ENFORCE_STAFF_TOTP === 'false') return false;
  return env.NODE_ENV === 'production';
}

export function getAdminOrigins(): string[] {
  return (env.ADMIN_ORIGIN ?? '')
    .split(',')
    .map((o) => o.trim())
    .filter(Boolean);
}

export function getAllowedOrigins(): string[] {
  const corsOrigins = env.CORS_ORIGIN.split(',')
    .map((o) => o.trim())
    .filter(Boolean);
  return Array.from(new Set([...corsOrigins, ...getAdminOrigins()]));
}
