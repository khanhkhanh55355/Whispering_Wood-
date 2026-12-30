import { randomUUID } from 'node:crypto';
import request from 'supertest';
import { describe, it, expect } from 'vitest';
import { createApp } from '../src/app';
import { env, envSchema } from '../src/config/env';
import { prisma } from '../src/lib/prisma';
import { hashPassword, signAccessToken } from '../src/lib/crypto';
import { encryptTotpSecret, generateTotpForStep, totpStepForTime } from '../src/lib/totp';
import { exportRateLimit } from '../src/middlewares/rateLimit.middleware';
import { cleanupAuditLogs } from './helpers/audit-cleanup';

function extractCookie(res: request.Response): string {
  const raw = res.headers['set-cookie'];
  const list = Array.isArray(raw) ? raw : raw ? [raw] : [];
  const tokenCookie = list.find((c) => c.startsWith('accessToken='));
  expect(tokenCookie).toBeTruthy();
  return tokenCookie!.split(';')[0]!;
}

describe('P0 & P1 Cyber Security Hardening', () => {
  it('enforces dedicated TOTP_ENCRYPTION_KEY and ORIGIN_VERIFY_SECRET for cloudflare in production env schema', () => {
    const baseProd = {
      ...env,
      NODE_ENV: 'production' as const,
      CORS_ORIGIN: 'https://whisperingwoods.vn',
      DATABASE_URL: 'postgresql://user:pass@db.example.com:5432/prod?sslmode=require',
      TURNSTILE_SECRET_KEY: 'turnstile-prod-secret',
      CLOUDINARY_CLOUD_NAME: 'demo-cloud',
      CLOUDINARY_API_KEY: 'demo-key',
      CLOUDINARY_API_SECRET: 'demo-secret',
      CLOUDINARY_UPLOAD_PRESET: 'restricted_signed',
      JWT_ACCESS_SECRET: 'j'.repeat(40),
      SEPAY_WEBHOOK_SECRET: 's'.repeat(40),
      SEPAY_ACCOUNT_NUMBER: '1234567890',
      SEPAY_BANK_CODE: 'MBBank',
      ORIGIN_VERIFY_SECRET: 'o'.repeat(40),
    };

    // Missing TOTP_ENCRYPTION_KEY rejected in production
    const missingTotp = envSchema.safeParse({ ...baseProd, TOTP_ENCRYPTION_KEY: undefined });
    expect(missingTotp.success).toBe(false);
    if (!missingTotp.success) {
      expect(missingTotp.error.issues.map((i) => i.path[0])).toContain('TOTP_ENCRYPTION_KEY');
    }

    // Reusing JWT_ACCESS_SECRET as TOTP_ENCRYPTION_KEY rejected in production
    const reusedKey = envSchema.safeParse({
      ...baseProd,
      TOTP_ENCRYPTION_KEY: baseProd.JWT_ACCESS_SECRET,
    });
    expect(reusedKey.success).toBe(false);
    if (!reusedKey.success) {
      expect(reusedKey.error.issues.map((i) => i.path[0])).toContain('TOTP_ENCRYPTION_KEY');
    }

    // CLIENT_IP_SOURCE=cloudflare without ORIGIN_VERIFY_SECRET rejected even if ALLOW_UNVERIFIED_ORIGIN=true
    const cfWithoutOrigin = envSchema.safeParse({
      ...baseProd,
      CLIENT_IP_SOURCE: 'cloudflare',
      ORIGIN_VERIFY_SECRET: undefined,
      ALLOW_UNVERIFIED_ORIGIN: 'true',
      TOTP_ENCRYPTION_KEY: 't'.repeat(40),
    });
    expect(cfWithoutOrigin.success).toBe(false);
    if (!cfWithoutOrigin.success) {
      expect(cfWithoutOrigin.error.issues.map((i) => i.path[0])).toContain('ORIGIN_VERIFY_SECRET');
    }

    // Valid production config passes
    const valid = envSchema.safeParse({
      ...baseProd,
      CLIENT_IP_SOURCE: 'cloudflare',
      TOTP_ENCRYPTION_KEY: 't'.repeat(40),
    });
    expect(valid.success).toBe(true);
  });

  it('refuses TOTP key fallback to JWT_ACCESS_SECRET when NODE_ENV is production', () => {
    const prevNodeEnv = env.NODE_ENV;
    const prevTotpKey = env.TOTP_ENCRYPTION_KEY;
    try {
      env.NODE_ENV = 'production';
      env.TOTP_ENCRYPTION_KEY = undefined;
      expect(() => encryptTotpSecret('JBSWY3DPEHPK3PXP')).toThrow(/TOTP_ENCRYPTION_KEY/);
    } finally {
      env.NODE_ENV = prevNodeEnv;
      env.TOTP_ENCRYPTION_KEY = prevTotpKey;
    }
  });

  it('trusts CF-Connecting-IP only after originVerify in production and rejects Bearer header in production', async () => {
    const prev = {
      nodeEnv: env.NODE_ENV,
      ipSource: env.CLIENT_IP_SOURCE,
      originSecret: env.ORIGIN_VERIFY_SECRET,
      cors: env.CORS_ORIGIN,
    };
    const password = 'Password123!';
    const admin = await prisma.user.create({
      data: {
        email: `p0-cf-admin-${randomUUID()}@example.com`,
        fullName: 'Cloudflare IP Admin',
        role: 'ADMIN',
        passwordHash: await hashPassword(password),
        mustChangePassword: false,
      },
    });
    try {
      env.NODE_ENV = 'production';
      env.CLIENT_IP_SOURCE = 'cloudflare';
      env.ORIGIN_VERIFY_SECRET = 'c'.repeat(40);
      env.CORS_ORIGIN = 'https://whisperingwoods.vn';
      const app = createApp();

      // Direct call without x-origin-verify is rejected (403)
      const unverified = await request(app)
        .get('/api/v1/me')
        .set('cf-connecting-ip', '203.0.113.77');
      expect(unverified.status).toBe(403);
      expect(unverified.body.error.code).toBe('ORIGIN_VERIFY_REJECTED');

      // Bearer header rejected in production even with valid JWT + valid origin secret
      const bearerToken = signAccessToken(admin);
      const bearerRes = await request(app)
        .get('/api/v1/me')
        .set('x-origin-verify', env.ORIGIN_VERIFY_SECRET)
        .set('Authorization', `Bearer ${bearerToken}`);
      expect(bearerRes.status).toBe(401);
      expect(bearerRes.body.error.code).toBe('AUTH_INVALID_CREDENTIALS');

      // Cookie login through verified Cloudflare origin records CF-Connecting-IP on AuditLog
      const loginRes = await request(app)
        .post('/api/v1/auth/admin/login')
        .set('Origin', 'https://whisperingwoods.vn')
        .set('x-origin-verify', env.ORIGIN_VERIFY_SECRET)
        .set('cf-connecting-ip', '203.0.113.88')
        .set('x-real-ip', '10.0.0.5')
        .send({ email: admin.email, password });
      expect(loginRes.status).toBe(200);

      const loginAudit = await prisma.auditLog.findFirst({
        where: { actorId: admin.id, action: 'ADMIN_LOGIN_SUCCESS' },
        orderBy: { createdAt: 'desc' },
      });
      expect(loginAudit).toBeTruthy();
      expect(loginAudit!.ipAddress).toBe('203.0.113.88');
    } finally {
      env.NODE_ENV = prev.nodeEnv;
      env.CLIENT_IP_SOURCE = prev.ipSource;
      env.ORIGIN_VERIFY_SECRET = prev.originSecret;
      env.CORS_ORIGIN = prev.cors;
      await cleanupAuditLogs({ OR: [{ actorId: admin.id }, { entityId: admin.id }] });
      await prisma.user.delete({ where: { id: admin.id } });
    }
  });

  it('enforces append-only PostgreSQL trigger on AuditLog (blocks UPDATE and direct DELETE)', async () => {
    const entry = await prisma.auditLog.create({
      data: {
        action: 'APPEND_ONLY_PROBE',
        entityType: 'System',
        entityId: randomUUID(),
        ipAddress: '198.51.100.50',
      },
    });
    try {
      await expect(
        prisma.auditLog.update({
          where: { id: entry.id },
          data: { reason: 'tampered' },
        }),
      ).rejects.toThrow(/append-only/i);

      await expect(
        prisma.auditLog.delete({
          where: { id: entry.id },
        }),
      ).rejects.toThrow(/append-only/i);

      const stillThere = await prisma.auditLog.findUnique({ where: { id: entry.id } });
      expect(stillThere).toBeTruthy();
      expect(stillThere!.ipAddress).toBe('198.51.100.50');
    } finally {
      await cleanupAuditLogs({ id: entry.id });
    }
  });

  it('enforces mandatory TOTP when ENFORCE_STAFF_TOTP=true, issues 8 recovery codes, supports one-time recovery login, Step-Up TOTP, and export rate limit', async () => {
    const app = createApp();
    const origin = 'http://localhost:3000';
    const prev = {
      enforce: env.ENFORCE_STAFF_TOTP,
      ipSource: env.CLIENT_IP_SOURCE,
    };
    const password = 'Password123!';
    const admin = await prisma.user.create({
      data: {
        email: `p1-admin-${randomUUID()}@example.com`,
        fullName: 'Enforced 2FA Admin',
        role: 'ADMIN',
        passwordHash: await hashPassword(password),
        mustChangePassword: false,
      },
    });
    try {
      env.ENFORCE_STAFF_TOTP = 'true';
      env.CLIENT_IP_SOURCE = 'railway';

      // 1. Login before 2FA setup -> succeeds with totpRequired: true
      const login1 = await request(app)
        .post('/api/v1/auth/admin/login')
        .set('Origin', origin)
        .set('x-real-ip', '198.51.100.90')
        .send({ email: admin.email, password });
      expect(login1.status).toBe(200);
      expect(login1.body.data.user.totpRequired).toBe(true);
      expect(login1.body.data.user.totpEnabled).toBe(false);
      const cookie1 = extractCookie(login1);

      // 2. Accessing /admin/dashboard is blocked with 403 TOTP_SETUP_REQUIRED
      const blockedDash = await request(app).get('/api/v1/admin/dashboard').set('Cookie', cookie1);
      expect(blockedDash.status).toBe(403);
      expect(blockedDash.body.error.code).toBe('TOTP_SETUP_REQUIRED');

      // 3. /auth/totp/setup and /auth/totp/confirm remain accessible to complete enrollment
      const setup = await request(app)
        .post('/api/v1/auth/totp/setup')
        .set('Origin', origin)
        .set('x-real-ip', '198.51.100.90')
        .set('Cookie', cookie1)
        .send({});
      expect(setup.status).toBe(200);
      const secret = setup.body.data.secret as string;

      const step = totpStepForTime();
      const confirm = await request(app)
        .post('/api/v1/auth/totp/confirm')
        .set('Origin', origin)
        .set('x-real-ip', '198.51.100.90')
        .set('Cookie', cookie1)
        .send({ code: generateTotpForStep(secret, step - 1) });
      expect(confirm.status).toBe(200);
      expect(confirm.body.data.user.totpEnabled).toBe(true);
      expect(confirm.body.data.user.totpRequired).toBe(false);
      expect(confirm.body.data.user.recoveryCodesRemaining).toBe(8);
      const recoveryCodes = confirm.body.data.recoveryCodes as string[];
      expect(recoveryCodes).toHaveLength(8);
      expect(recoveryCodes[0]).toMatch(/^[2-9A-HJ-NP-Z]{4}-[2-9A-HJ-NP-Z]{4}$/);
      const cookie2 = extractCookie(confirm);

      // DB stores hashed recovery codes, never plaintext
      const dbUser = await prisma.user.findUniqueOrThrow({ where: { id: admin.id } });
      expect(dbUser.totpRecoveryHashes).toHaveLength(8);
      expect(dbUser.totpRecoveryHashes.join(',')).not.toContain(recoveryCodes[0]!);

      // 4. Dashboard now succeeds
      const okDash = await request(app).get('/api/v1/admin/dashboard').set('Cookie', cookie2);
      expect(okDash.status).toBe(200);

      // 5. Step-Up TOTP enforced on PUT /admin/settings
      const noStepUp = await request(app)
        .put('/api/v1/admin/settings')
        .set('Origin', origin)
        .set('x-real-ip', '198.51.100.90')
        .set('Cookie', cookie2)
        .send({ reservationMinutes: 10 });
      expect(noStepUp.status).toBe(403);
      expect(noStepUp.body.error.code).toBe('STEP_UP_TOTP_REQUIRED');

      const badStepUp = await request(app)
        .put('/api/v1/admin/settings')
        .set('Origin', origin)
        .set('x-real-ip', '198.51.100.90')
        .set('Cookie', cookie2)
        .set('x-step-up-totp', '000000')
        .send({ reservationMinutes: 10 });
      expect(badStepUp.status).toBe(401);
      expect(badStepUp.body.error.code).toBe('AUTH_INVALID_TOTP');

      const okStepUp = await request(app)
        .put('/api/v1/admin/settings')
        .set('Origin', origin)
        .set('x-real-ip', '198.51.100.90')
        .set('Cookie', cookie2)
        .set('x-step-up-totp', generateTotpForStep(secret, step))
        .send({ reservationMinutes: 10 });
      expect(okStepUp.status).toBe(200);

      // 6. Login with one-time recovery code succeeds once and cannot be replayed
      const rcLogin1 = await request(app)
        .post('/api/v1/auth/admin/login')
        .set('Origin', origin)
        .set('x-real-ip', '198.51.100.91')
        .send({ email: admin.email, password, recoveryCode: recoveryCodes[0] });
      expect(rcLogin1.status).toBe(200);
      expect(rcLogin1.body.data.user.recoveryCodesRemaining).toBe(7);
      const cookie3 = extractCookie(rcLogin1);

      const rcReplay = await request(app)
        .post('/api/v1/auth/admin/login')
        .set('Origin', origin)
        .set('x-real-ip', '198.51.100.92')
        .send({ email: admin.email, password, recoveryCode: recoveryCodes[0] });
      expect(rcReplay.status).toBe(401);
      expect(rcReplay.body.error.code).toBe('AUTH_INVALID_TOTP');

      // 7. Regenerate recovery codes invalidates remaining old codes
      const regen = await request(app)
        .post('/api/v1/auth/totp/recovery-codes')
        .set('Origin', origin)
        .set('x-real-ip', '198.51.100.91')
        .set('Cookie', cookie3)
        .send({ currentPassword: password, code: generateTotpForStep(secret, step + 1) });
      expect(regen.status).toBe(200);
      expect(regen.body.data.recoveryCodes).toHaveLength(8);
      expect(regen.body.data.user.recoveryCodesRemaining).toBe(8);
      const cookie4 = extractCookie(regen);

      const oldRcAfterRegen = await request(app)
        .post('/api/v1/auth/admin/login')
        .set('Origin', origin)
        .set('x-real-ip', '198.51.100.93')
        .send({ email: admin.email, password, recoveryCode: recoveryCodes[1] });
      expect(oldRcAfterRegen.status).toBe(401);

      // 8. Export audit log + export rate limit (10 / 15m per user)
      exportRateLimit.resetKey(admin.id);
      for (let i = 0; i < 10; i++) {
        const exp = await request(app)
          .get('/api/v1/admin/orders/export')
          .set('x-real-ip', '198.51.100.91')
          .set('Cookie', cookie4);
        expect(exp.status).toBe(200);
      }
      const rateLimited = await request(app)
        .get('/api/v1/admin/orders/export')
        .set('x-real-ip', '198.51.100.91')
        .set('Cookie', cookie4);
      expect(rateLimited.status).toBe(429);
      expect(rateLimited.body.error.code).toBe('RATE_LIMIT_EXCEEDED');

      const audits = await prisma.auditLog.findMany({
        where: { actorId: admin.id },
      });
      const actions = new Set(audits.map((a) => a.action));
      expect(actions.has('TOTP_RECOVERY_USED')).toBe(true);
      expect(actions.has('TOTP_RECOVERY_REGENERATED')).toBe(true);
      expect(actions.has('ORDERS_EXPORTED')).toBe(true);
      expect(audits.every((a) => Boolean(a.ipAddress))).toBe(true);
    } finally {
      env.ENFORCE_STAFF_TOTP = prev.enforce;
      env.CLIENT_IP_SOURCE = prev.ipSource;
      exportRateLimit.resetKey(admin.id);
      await cleanupAuditLogs({ OR: [{ actorId: admin.id }, { entityId: admin.id }] });
      await prisma.user.delete({ where: { id: admin.id } });
    }
  }, 60000);
});
