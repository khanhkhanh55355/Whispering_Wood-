import { randomUUID } from 'node:crypto';
import request from 'supertest';
import { describe, it, expect, beforeEach } from 'vitest';
import { createApp } from '../src/app';
import { env, envSchema } from '../src/config/env';
import { prisma } from '../src/lib/prisma';
import { hashPassword } from '../src/lib/crypto';
import { encryptTotpSecret, generateTotpSecret } from '../src/lib/totp';
import { authRateLimit } from '../src/middlewares/rateLimit.middleware';
import { cleanupAuditLogs } from './helpers/audit-cleanup';

function extractCookie(res: request.Response): string {
  const raw = res.headers['set-cookie'];
  const list = Array.isArray(raw) ? raw : raw ? [raw] : [];
  const tokenCookie = list.find((c) => c.startsWith('accessToken='));
  expect(tokenCookie).toBeTruthy();
  return tokenCookie!.split(';')[0]!;
}

describe('Admin Subdomain Origin Isolation (ADMIN_ORIGIN)', () => {
  beforeEach(() => {
    for (const key of ['::ffff:127.0.0.1', '::1', '127.0.0.1']) authRateLimit.resetKey(key);
  });

  it('validates ADMIN_ORIGIN as explicit HTTPS origin in production env schema', () => {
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
      TOTP_ENCRYPTION_KEY: 't'.repeat(40),
      SEPAY_WEBHOOK_SECRET: 's'.repeat(40),
      SEPAY_ACCOUNT_NUMBER: '1234567890',
      SEPAY_BANK_CODE: 'MBBank',
      ORIGIN_VERIFY_SECRET: 'o'.repeat(40),
    };

    const httpAdmin = envSchema.safeParse({
      ...baseProd,
      ADMIN_ORIGIN: 'http://erp.whisperingwoods.vn',
    });
    expect(httpAdmin.success).toBe(false);

    const httpsAdmin = envSchema.safeParse({
      ...baseProd,
      ADMIN_ORIGIN: 'https://erp.whisperingwoods.vn',
    });
    expect(httpsAdmin.success).toBe(true);
  });

  it('blocks cross-portal logins even without ADMIN_ORIGIN without leaking role or TOTP state', async () => {
    const suffix = randomUUID().slice(0, 8);
    const password = 'ValidPassword123!';
    const passwordHash = await hashPassword(password);
    const adminEmail = `admin-portal-${suffix}@test.local`;
    const staffEmail = `staff-portal-${suffix}@test.local`;
    const memberEmail = `member-portal-${suffix}@test.local`;

    const [adminUser, staffUser, memberUser] = await Promise.all([
      prisma.user.create({
        data: {
          email: adminEmail,
          canonicalEmail: adminEmail,
          passwordHash,
          fullName: 'Portal Admin',
          role: 'ADMIN',
          emailVerifiedAt: new Date(),
          totpSecretEnc: encryptTotpSecret(generateTotpSecret()),
          totpEnabledAt: new Date(),
        },
      }),
      prisma.user.create({
        data: {
          email: staffEmail,
          canonicalEmail: staffEmail,
          passwordHash,
          fullName: 'Portal Staff',
          role: 'STAFF',
          emailVerifiedAt: new Date(),
        },
      }),
      prisma.user.create({
        data: {
          email: memberEmail,
          canonicalEmail: memberEmail,
          passwordHash,
          fullName: 'Portal Member',
          role: 'MEMBER',
          emailVerifiedAt: new Date(),
        },
      }),
    ]);

    const prevAdminOrigin = env.ADMIN_ORIGIN;
    env.ADMIN_ORIGIN = undefined;
    const app = createApp();

    try {
      // Admin with TOTP enabled cannot log in on Storefront and must NOT leak TOTP_REQUIRED or audit ADMIN_LOGIN_SUCCESS
      const adminOnStore = await request(app)
        .post('/api/v1/auth/login')
        .send({ email: adminEmail, password });
      expect(adminOnStore.status).toBe(401);
      expect(adminOnStore.body.error.code).toBe('AUTH_INVALID_CREDENTIALS');
      expect(adminOnStore.headers['set-cookie']).toBeUndefined();

      const staffOnStore = await request(app)
        .post('/api/v1/auth/login')
        .send({ email: staffEmail, password });
      expect(staffOnStore.status).toBe(401);
      expect(staffOnStore.body.error.code).toBe('AUTH_INVALID_CREDENTIALS');
      expect(staffOnStore.headers['set-cookie']).toBeUndefined();

      // Storefront login must not poison admin/staff failedLoginCount or write ADMIN_LOGIN_SUCCESS
      const [freshAdmin, freshStaff, adminAudits] = await Promise.all([
        prisma.user.findUniqueOrThrow({ where: { id: adminUser.id } }),
        prisma.user.findUniqueOrThrow({ where: { id: staffUser.id } }),
        prisma.auditLog.count({
          where: { actorId: { in: [adminUser.id, staffUser.id] }, action: 'ADMIN_LOGIN_SUCCESS' },
        }),
      ]);
      expect(freshAdmin.failedLoginCount).toBe(0);
      expect(freshStaff.failedLoginCount).toBe(0);
      expect(adminAudits).toBe(0);

      // Member cannot log in via ERP admin login endpoint
      const memberOnAdmin = await request(app)
        .post('/api/v1/auth/admin/login')
        .send({ email: memberEmail, password });
      expect(memberOnAdmin.status).toBe(401);
      expect(memberOnAdmin.body.error.code).toBe('AUTH_INVALID_CREDENTIALS');
      expect(memberOnAdmin.headers['set-cookie']).toBeUndefined();
      expect(
        (await prisma.user.findUniqueOrThrow({ where: { id: memberUser.id } })).failedLoginCount,
      ).toBe(0);

      // Staff logs in via ERP admin login endpoint successfully; Member logs in via Storefront endpoint
      const staffOnAdmin = await request(app)
        .post('/api/v1/auth/admin/login')
        .send({ email: staffEmail, password });
      expect(staffOnAdmin.status).toBe(200);
      extractCookie(staffOnAdmin);

      const memberOnStore = await request(app)
        .post('/api/v1/auth/login')
        .send({ email: memberEmail, password });
      expect(memberOnStore.status).toBe(200);
      extractCookie(memberOnStore);
    } finally {
      env.ADMIN_ORIGIN = prevAdminOrigin;
      await cleanupAuditLogs({
        actorId: { in: [adminUser.id, staffUser.id, memberUser.id] },
      });
      await prisma.user.deleteMany({
        where: { id: { in: [adminUser.id, staffUser.id, memberUser.id] } },
      });
    }
  });

  it('isolates /api/v1/admin/*, /api/v1/staff/*, and role logins by origin when ADMIN_ORIGIN is set', async () => {
    const suffix = randomUUID().slice(0, 8);
    const password = 'ValidPassword123!';
    const passwordHash = await hashPassword(password);
    const adminEmail = `admin-origin-${suffix}@test.local`;
    const staffEmail = `staff-origin-${suffix}@test.local`;
    const memberEmail = `member-origin-${suffix}@test.local`;

    const [adminUser, staffUser, memberUser] = await Promise.all([
      prisma.user.create({
        data: {
          email: adminEmail,
          canonicalEmail: adminEmail,
          passwordHash,
          fullName: 'Origin Admin',
          role: 'ADMIN',
          emailVerifiedAt: new Date(),
        },
      }),
      prisma.user.create({
        data: {
          email: staffEmail,
          canonicalEmail: staffEmail,
          passwordHash,
          fullName: 'Origin Staff',
          role: 'STAFF',
          emailVerifiedAt: new Date(),
        },
      }),
      prisma.user.create({
        data: {
          email: memberEmail,
          canonicalEmail: memberEmail,
          passwordHash,
          fullName: 'Origin Member',
          role: 'MEMBER',
          emailVerifiedAt: new Date(),
        },
      }),
    ]);

    const prevAdminOrigin = env.ADMIN_ORIGIN;
    const storeOrigin = env.CORS_ORIGIN.split(',')[0]!.trim();
    const adminOrigin = 'https://erp.whisperingwoods.test';
    env.ADMIN_ORIGIN = adminOrigin;
    const app = createApp();

    try {
      // 1. Admin/Staff cannot log in from Storefront origin on either endpoint (no cookie, no role oracle)
      const adminOnStore = await request(app)
        .post('/api/v1/auth/login')
        .set('Origin', storeOrigin)
        .send({ email: adminEmail, password });
      expect(adminOnStore.status).toBe(401);
      expect(adminOnStore.body.error.code).toBe('AUTH_INVALID_CREDENTIALS');
      expect(adminOnStore.headers['set-cookie']).toBeUndefined();

      const staffOnStore = await request(app)
        .post('/api/v1/auth/login')
        .set('Origin', storeOrigin)
        .send({ email: staffEmail, password });
      expect(staffOnStore.status).toBe(401);
      expect(staffOnStore.body.error.code).toBe('AUTH_INVALID_CREDENTIALS');
      expect(staffOnStore.headers['set-cookie']).toBeUndefined();

      const adminEndpointFromStore = await request(app)
        .post('/api/v1/auth/admin/login')
        .set('Origin', storeOrigin)
        .send({ email: adminEmail, password });
      expect(adminEndpointFromStore.status).toBe(403);
      expect(adminEndpointFromStore.body.error.code).toBe('ADMIN_ORIGIN_REJECTED');
      expect(adminEndpointFromStore.headers['set-cookie']).toBeUndefined();

      // 2. Member cannot log in from Admin origin on either endpoint (no cookie issued)
      const memberOnAdminStoreEndpoint = await request(app)
        .post('/api/v1/auth/login')
        .set('Origin', adminOrigin)
        .send({ email: memberEmail, password });
      expect(memberOnAdminStoreEndpoint.status).toBe(403);
      expect(memberOnAdminStoreEndpoint.body.error.code).toBe('AUTH_FORBIDDEN');
      expect(memberOnAdminStoreEndpoint.headers['set-cookie']).toBeUndefined();

      const memberOnAdminEndpoint = await request(app)
        .post('/api/v1/auth/admin/login')
        .set('Origin', adminOrigin)
        .send({ email: memberEmail, password });
      expect(memberOnAdminEndpoint.status).toBe(401);
      expect(memberOnAdminEndpoint.body.error.code).toBe('AUTH_INVALID_CREDENTIALS');
      expect(memberOnAdminEndpoint.headers['set-cookie']).toBeUndefined();

      // 3. Member logs in from Storefront origin successfully
      const memberOnStore = await request(app)
        .post('/api/v1/auth/login')
        .set('Origin', storeOrigin)
        .send({ email: memberEmail, password });
      expect(memberOnStore.status).toBe(200);
      extractCookie(memberOnStore);

      // 4. Admin and Staff log in from Admin origin successfully via /auth/admin/login
      const adminLogin = await request(app)
        .post('/api/v1/auth/admin/login')
        .set('Origin', adminOrigin)
        .send({ email: adminEmail, password });
      expect(adminLogin.status).toBe(200);
      const adminCookie = extractCookie(adminLogin);

      const staffLogin = await request(app)
        .post('/api/v1/auth/admin/login')
        .set('Origin', adminOrigin)
        .send({ email: staffEmail, password });
      expect(staffLogin.status).toBe(200);
      const staffCookie = extractCookie(staffLogin);

      // 5. Storefront origin is blocked from calling /api/v1/admin/* and /api/v1/staff/*
      const adminApiFromStore = await request(app)
        .get('/api/v1/admin/dashboard')
        .set('Cookie', adminCookie)
        .set('Origin', storeOrigin);
      expect(adminApiFromStore.status).toBe(403);
      expect(adminApiFromStore.body.error.code).toBe('ADMIN_ORIGIN_REJECTED');

      const staffApiFromStoreReferer = await request(app)
        .get('/api/v1/staff/dashboard')
        .set('Cookie', staffCookie)
        .set('Referer', `${storeOrigin}/tai-khoan`);
      expect(staffApiFromStoreReferer.status).toBe(403);
      expect(staffApiFromStoreReferer.body.error.code).toBe('ADMIN_ORIGIN_REJECTED');

      // 6. Browser navigation with stripped Origin/Referer from non-same-origin is rejected
      const strippedBrowserReq = await request(app)
        .get('/api/v1/admin/dashboard')
        .set('Cookie', adminCookie)
        .set('sec-fetch-mode', 'navigate')
        .set('sec-fetch-site', 'same-site');
      expect(strippedBrowserReq.status).toBe(403);
      expect(strippedBrowserReq.body.error.code).toBe('ADMIN_ORIGIN_REJECTED');

      // 7. Admin origin calls /api/v1/admin/* and /api/v1/staff/* successfully
      const adminApiFromAdmin = await request(app)
        .get('/api/v1/admin/dashboard')
        .set('Cookie', adminCookie)
        .set('Origin', adminOrigin);
      expect(adminApiFromAdmin.status).toBe(200);

      const staffApiFromAdmin = await request(app)
        .get('/api/v1/staff/dashboard')
        .set('Cookie', staffCookie)
        .set('Referer', `${adminOrigin}/admin`);
      expect(staffApiFromAdmin.status).toBe(200);

      // 8. CORS preflight allows ADMIN_ORIGIN automatically
      const preflight = await request(app)
        .options('/api/v1/admin/dashboard')
        .set('Origin', adminOrigin)
        .set('Access-Control-Request-Method', 'GET');
      expect(preflight.status).toBe(204);
      expect(preflight.headers['access-control-allow-origin']).toBe(adminOrigin);
    } finally {
      env.ADMIN_ORIGIN = prevAdminOrigin;
      await cleanupAuditLogs({
        actorId: { in: [adminUser.id, staffUser.id, memberUser.id] },
      });
      await prisma.user.deleteMany({
        where: { id: { in: [adminUser.id, staffUser.id, memberUser.id] } },
      });
    }
  });
});
