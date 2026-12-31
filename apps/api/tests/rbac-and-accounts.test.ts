import { cleanupAuditLogs } from './helpers/audit-cleanup';
import request from 'supertest';
import { randomUUID } from 'node:crypto';
import express from 'express';
import { errorMiddleware } from '../src/middlewares/error.middleware';
import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import { beforeAll, afterAll, beforeEach, describe, it, expect, vi } from 'vitest';
import { createApp } from '../src/app';
import { prisma } from '../src/lib/prisma';
import { env } from '../src/config/env';
import { authRateLimit } from '../src/middlewares/rateLimit.middleware';
import { hashToken } from '../src/lib/crypto';
import * as emailAdapter from '../src/integrations/resend.adapter';
import * as googleAdapter from '../src/integrations/google-oauth.adapter';
import { forgotPassword } from '../src/services/auth.service';
import { purgeScheduledAccountDeletions } from '../src/jobs/purge-deleted-accounts.job';
const app = createApp();
const prefix = randomUUID();
const ids: string[] = [];
let admin: string, member: string, staff: string;
const token = (id: string) => jwt.sign({ sub: id, tokenVersion: 0 }, env.JWT_ACCESS_SECRET);
const auth = (id: string) => ({ Authorization: `Bearer ${token(id)}` });
async function user(role: 'ADMIN' | 'STAFF' | 'MEMBER') {
  const u = await prisma.user.create({
    data: {
      email: `${prefix}-${role.toLowerCase()}-${ids.length}@example.com`,
      fullName: role,
      role,
      phone: '0909123456',
      passwordHash: await bcrypt.hash('Password123', 4),
    },
  });
  ids.push(u.id);
  return u.id;
}
describe('RBAC and accounts', () => {
  it('rejects malformed JSON without logging submitted credentials', async () => {
    const errors = vi.spyOn(console, 'error').mockImplementation(() => {});
    const warns = vi.spyOn(console, 'warn').mockImplementation(() => {});
    try {
      const malformed = await request(app)
        .post('/api/v1/auth/register')
        .set('Content-Type', 'application/json')
        .send('{"password":"DoNotLogThis123",');
      expect(malformed.status).toBe(400);
      expect(malformed.body.error.code).toBe('VALIDATION_ERROR');
      expect(errors).not.toHaveBeenCalled();
      expect(warns).toHaveBeenCalledTimes(1);
      expect(JSON.stringify(warns.mock.calls)).not.toContain('DoNotLogThis123');
      expect(JSON.parse(String(warns.mock.calls[0]![0]))).toMatchObject({
        level: 'warn',
        event: 'request_failed',
        path: '/api/v1/auth',
        statusCode: 400,
        errorCode: 'VALIDATION_ERROR',
      });
    } finally {
      errors.mockRestore();
      warns.mockRestore();
    }
  });
  it('rejects oversized JSON with the standard 413 response', async () => {
    const warns = vi.spyOn(console, 'warn').mockImplementation(() => {});
    try {
      const oversized = await request(app)
        .post('/api/v1/auth/register')
        .send({ password: 'x'.repeat(2 * 1024 * 1024 + 100) });
      expect(oversized.status).toBe(413);
      expect(oversized.body.error.code).toBe('PAYLOAD_TOO_LARGE');
    } finally {
      warns.mockRestore();
    }
  });
  it('logs router-level 401 failures at warn level with safe static prefix only', async () => {
    const errors = vi.spyOn(console, 'error').mockImplementation(() => {});
    const warns = vi.spyOn(console, 'warn').mockImplementation(() => {});
    try {
      const res = await request(app).get('/api/v1/admin/customers/secret-customer-id');
      expect(res.status).toBe(401);
      expect(errors).not.toHaveBeenCalled();
      expect(warns).toHaveBeenCalledTimes(1);
      const entry = JSON.parse(String(warns.mock.calls[0]![0]));
      expect(entry).toMatchObject({
        level: 'warn',
        event: 'request_failed',
        method: 'GET',
        path: '/api/v1/admin',
        statusCode: 401,
        errorCode: 'AUTH_INVALID_CREDENTIALS',
      });
      expect(JSON.stringify(entry)).not.toContain('secret-customer-id');
    } finally {
      errors.mockRestore();
      warns.mockRestore();
    }
  });
  it('keeps unexpected error messages and request secrets out of server logs', async () => {
    const logged = vi.spyOn(console, 'error').mockImplementation(() => {});
    try {
      const failing = express();
      failing.get('/test', () => {
        throw new Error('DoNotLogThis123');
      });
      failing.use(errorMiddleware);
      const response = await request(failing).get('/test');
      expect(response.status).toBe(500);
      expect(response.body.error.code).toBe('INTERNAL_SERVER_ERROR');
      expect(logged.mock.calls.flat().map(String).join(' ')).not.toContain('DoNotLogThis123');
      expect(logged).toHaveBeenCalled();
    } finally {
      logged.mockRestore();
    }
  });
  beforeEach(() => {
    authRateLimit.resetKey('::ffff:127.0.0.1');
    authRateLimit.resetKey('127.0.0.1');
  });
  beforeAll(async () => {
    admin = await user('ADMIN');
    staff = await user('STAFF');
    member = await user('MEMBER');
  });
  afterAll(async () => {
    await prisma.authToken.deleteMany({ where: { userId: { in: ids } } });
    await prisma.paymentTransaction.deleteMany({ where: { order: { userId: { in: ids } } } });
    await prisma.order.deleteMany({ where: { userId: { in: ids } } });
    await cleanupAuditLogs({ actorId: { in: ids } });
    await prisma.user.deleteMany({ where: { id: { in: ids } } });
    await prisma.$disconnect();
  });
  it('TC-10: protects admin routes and separates STAFF from ADMIN', async () => {
    expect((await request(app).get('/api/v1/admin/customers')).status).toBe(401);
    for (const id of [member, staff])
      expect((await request(app).get('/api/v1/admin/customers').set(auth(id))).status).toBe(403);
    expect((await request(app).get('/api/v1/admin/customers').set(auth(admin))).status).toBe(200);
    expect(
      (await request(app).patch('/api/v1/me').set(auth(member)).send({ role: 'ADMIN' })).status,
    ).toBe(400);
    const response = await request(app).get('/api/v1/me').set(auth(member));
    expect(response.body.data.passwordHash).toBeUndefined();
    expect(response.body.data.googleId).toBeUndefined();
  });
  it('TC-11: queues deletion for 7 days, allows Admin restore, and anonymizes PII after 7 days while retaining orders', async () => {
    const doomed = await user('MEMBER');
    const doomedUser = await prisma.user.findUniqueOrThrow({ where: { id: doomed } });
    await prisma.address.create({
      data: {
        userId: doomed,
        fullName: 'Saved Address',
        phone: '0909123456',
        province: 'HCM',
        district: 'Q1',
        ward: 'P1',
        street: '123 Forest St',
        isDefault: true,
      },
    });
    for (let i = 0; i < 2; i++)
      await prisma.order.create({
        data: {
          orderCode: `${prefix}-${i}`,
          userId: doomed,
          customerName: 'Archived invoice',
          customerPhone: '0909123456',
          province: 'HCM',
          district: 'Q1',
          ward: 'P1',
          street: '1',
          shippingMethod: 'SPX_STANDARD',
          status: 'COMPLETED',
          paymentStatus: 'PAID',
          paidAt: new Date(),
          subtotal: 1000,
          finalAmount: 1000,
          expiresAt: new Date(),
          payments: {
            create: {
              sepayTxId: `${prefix}-payment-${i}`,
              amount: 1000,
              content: `${prefix}-${i}`,
              rawPayload: {},
              paidAt: new Date(),
            },
          },
        },
      });

    // 1. Member requests deletion -> enters 7-day grace queue (sessions revoked, PII & addresses retained)
    const scheduledRes = await request(app)
      .post('/api/v1/me/delete-account')
      .set(auth(doomed))
      .send({ password: 'Password123' });
    expect(scheduledRes.status).toBe(200);
    expect(scheduledRes.body.data.deletionScheduledAt).toBeTruthy();

    const queued = await prisma.user.findUniqueOrThrow({ where: { id: doomed } });
    expect(queued.isDeleted).toBe(false);
    expect(queued.deletionScheduledAt).not.toBeNull();
    expect(queued.phone).toBe('0909123456');
    expect(await prisma.address.count({ where: { userId: doomed } })).toBe(1);
    expect((await request(app).get('/api/v1/me').set(auth(doomed))).status).toBe(401);

    // Login blocked with ACCOUNT_PENDING_DELETION; duplicate registration blocked while email reserved
    const pendingLogin = await request(app)
      .post('/api/v1/auth/login')
      .send({ email: doomedUser.email, password: 'Password123' });
    expect(pendingLogin.status).toBe(403);
    expect(pendingLogin.body.error.code).toBe('ACCOUNT_PENDING_DELETION');

    const dupReg = await request(app)
      .post('/api/v1/auth/register')
      .send({ email: doomedUser.email, password: 'Password123', fullName: 'Dup' });
    expect(dupReg.status).toBe(409);

    // 2. Admin restores within 7 days -> full account & login restored
    const restoredRes = await request(app)
      .post(`/api/v1/admin/customers/${doomed}/restore`)
      .set(auth(admin))
      .send({ reason: 'Khách liên hệ CSKH yêu cầu khôi phục trong 7 ngày' });
    expect(restoredRes.status).toBe(200);
    expect(restoredRes.body.data.deletionScheduledAt).toBeNull();
    expect(restoredRes.body.data.email).toBe(doomedUser.email);
    expect(await prisma.address.count({ where: { userId: doomed } })).toBe(1);

    const relogin = await request(app)
      .post('/api/v1/auth/login')
      .send({ email: doomedUser.email, password: 'Password123' });
    expect(relogin.status).toBe(200);
    const freshCookie = relogin.headers['set-cookie']!;

    // 3. Member requests deletion again; after 7 days, purge job anonymizes PII & deletes addresses while keeping orders
    expect(
      (
        await request(app)
          .post('/api/v1/me/delete-account')
          .set('Origin', env.CORS_ORIGIN.split(',')[0]!.trim())
          .set('Cookie', freshCookie)
          .send({ password: 'Password123' })
      ).status,
    ).toBe(200);

    const purged = await purgeScheduledAccountDeletions(new Date(Date.now() + 8 * 86400_000));
    expect(purged).toBeGreaterThanOrEqual(1);

    const deleted = await prisma.user.findUniqueOrThrow({ where: { id: doomed } });
    expect(deleted.isDeleted).toBe(true);
    expect(deleted.deletionScheduledAt).toBeNull();
    expect(deleted.phone).toBeNull();
    expect(deleted.passwordHash).toBeNull();
    expect(await prisma.address.count({ where: { userId: doomed } })).toBe(0);
    expect(await prisma.order.count({ where: { userId: doomed } })).toBe(2);
    expect(await prisma.paymentTransaction.count({ where: { order: { userId: doomed } } })).toBe(2);
    expect((await prisma.order.findFirstOrThrow({ where: { userId: doomed } })).customerName).toBe(
      'Archived invoice',
    );
    expect(
      (
        await request(app)
          .post(`/api/v1/admin/customers/${doomed}/restore`)
          .set(auth(admin))
          .send({ reason: 'Too late' })
      ).status,
    ).toBe(404);
  });
  it('TC-14: validates credentials, forces first password change, revokes suspended sessions', async () => {
    const email = `${prefix}-newstaff@example.com`;
    expect(
      (
        await request(app)
          .post('/api/v1/admin/staff')
          .set(auth(admin))
          .send({ email, fullName: 'Staff', password: 'weak' })
      ).status,
    ).toBe(400);
    const created = await request(app).post('/api/v1/admin/staff').set(auth(admin)).send({
      email: email.toUpperCase(),
      fullName: 'Staff',
      password: 'Password123',
      phone: '0909123456',
    });
    expect(created.status).toBe(201);
    ids.push(created.body.data.id);
    expect(created.body.data.email).toBe(email);
    expect(created.body.data.mustChangePassword).toBe(true);
    expect(
      (await request(app).get('/api/v1/me/addresses').set(auth(created.body.data.id))).status,
    ).toBe(403);
    expect(
      (
        await request(app)
          .post('/api/v1/auth/change-password')
          .set(auth(created.body.data.id))
          .send({ currentPassword: 'Password123', password: 'Changed123' })
      ).status,
    ).toBe(200);
    expect((await request(app).get('/api/v1/me').set(auth(created.body.data.id))).status).toBe(401);
    expect(
      (
        await request(app)
          .patch(`/api/v1/admin/staff/${staff}`)
          .set(auth(admin))
          .send({ isSuspended: true, reason: 'Offboarding' })
      ).status,
    ).toBe(200);
    const suspended = await request(app).get('/api/v1/me').set(auth(staff));
    expect(suspended.status).toBe(403);
    expect(suspended.body.error.code).toBe('ACCOUNT_SUSPENDED');
  });
  it('consumes verification/reset tokens once, enforces expiry and invalidates old JWTs', async () => {
    const id = await user('MEMBER');
    const resetToken = randomUUID() + randomUUID();
    await prisma.authToken.create({
      data: {
        userId: id,
        purpose: 'PASSWORD_RESET',
        tokenHash: hashToken(resetToken),
        expiresAt: new Date(Date.now() + 900_000),
      },
    });
    const reset = await request(app)
      .post('/api/v1/auth/reset-password')
      .send({ token: resetToken, password: 'NewPassword123' });
    expect(reset.status).toBe(200);
    expect((await request(app).get('/api/v1/me').set(auth(id))).status).toBe(401);
    expect(
      (
        await request(app)
          .post('/api/v1/auth/reset-password')
          .send({ token: resetToken, password: 'NewPassword123' })
      ).status,
    ).toBe(400);
    const expired = randomUUID() + randomUUID();
    await prisma.authToken.create({
      data: {
        userId: id,
        purpose: 'PASSWORD_RESET',
        tokenHash: hashToken(expired),
        expiresAt: new Date(Date.now() - 1),
      },
    });
    expect(
      (
        await request(app)
          .post('/api/v1/auth/reset-password')
          .send({ token: expired, password: 'NewPassword123' })
      ).status,
    ).toBe(400);
    const verify = randomUUID() + randomUUID();
    await prisma.authToken.create({
      data: {
        userId: id,
        purpose: 'EMAIL_VERIFY',
        tokenHash: hashToken(verify),
        expiresAt: new Date(Date.now() + 900_000),
      },
    });
    expect(
      (await request(app).post('/api/v1/auth/verify-email').send({ token: verify })).status,
    ).toBe(200);
    expect((await prisma.user.findUniqueOrThrow({ where: { id } })).emailVerifiedAt).not.toBeNull();
    expect(
      (await request(app).post('/api/v1/auth/verify-email').send({ token: verify })).status,
    ).toBe(400);
    const email = (await prisma.user.findUniqueOrThrow({ where: { id } })).email;
    const logged = await request(app)
      .post('/api/v1/auth/login')
      .send({ email: email.toUpperCase(), password: 'NewPassword123' });
    expect(logged.status).toBe(200);
    expect(
      (
        await request(app)
          .post('/api/v1/auth/logout')
          .set(
            'Authorization',
            `Bearer ${decodeURIComponent(String(logged.headers['set-cookie'][0]).split(';')[0]!.slice('accessToken='.length))}`,
          )
      ).status,
    ).toBe(200);
    expect(
      (
        await request(app)
          .get('/api/v1/me')
          .set(
            'Authorization',
            `Bearer ${decodeURIComponent(String(logged.headers['set-cookie'][0]).split(';')[0]!.slice('accessToken='.length))}`,
          )
      ).status,
    ).toBe(401);
  });
  it('registers MEMBER, sends verification/reset links and stores only hashes', async () => {
    const send = vi.spyOn(emailAdapter, 'sendEmail').mockResolvedValue(undefined);
    try {
      const email = `${prefix}-registered@example.com`;
      const created = await request(app)
        .post('/api/v1/auth/register')
        .send({ email: email.toUpperCase(), fullName: 'New Member', password: 'Password123' });
      expect(created.status).toBe(201);
      ids.push(created.body.data.id);
      expect(created.body.data.email).toBe(email);
      expect(created.body.data.role).toBe('MEMBER');
      const link = String(send.mock.calls[0]?.[2].link);
      const rawToken = new URL(link).searchParams.get('verifyToken')!;
      expect(rawToken).toHaveLength(64);
      const saved = await prisma.authToken.findUniqueOrThrow({
        where: { tokenHash: hashToken(rawToken) },
      });
      expect(saved.purpose).toBe('EMAIL_VERIFY');
      expect(saved.tokenHash).not.toBe(rawToken);
      const start = Date.now();
      expect((await request(app).post('/api/v1/auth/forgot-password').send({ email })).status).toBe(
        200,
      );
      await vi.waitFor(() => expect(send).toHaveBeenCalledTimes(2));
      const reset = await prisma.authToken.findFirstOrThrow({
        where: { userId: created.body.data.id, purpose: 'PASSWORD_RESET' },
      });
      expect(reset.expiresAt.getTime()).toBeGreaterThanOrEqual(start + 899_000);
      expect(reset.expiresAt.getTime()).toBeLessThan(Date.now() + 901_000);
      expect(send.mock.calls[1]?.[2].link).toContain('/quen-mat-khau?resetToken=');
      const absent = await request(app)
        .post('/api/v1/auth/forgot-password')
        .send({ email: `${prefix}-absent@example.com` });
      expect(absent.status).toBe(200);
      expect(send).toHaveBeenCalledTimes(2);
    } finally {
      send.mockRestore();
    }
  });
  it('limits Google login to MEMBER and handles verified provider identity', async () => {
    const email = `${prefix}-google@example.com`;
    const verify = vi.spyOn(googleAdapter, 'verifyGoogleIdToken').mockResolvedValue({
      email,
      fullName: 'Google Member',
      googleId: `${prefix}-google`,
      authoritativeEmail: true,
    });
    try {
      const result = await request(app)
        .post('/api/v1/auth/google')
        .send({ idToken: 'provider-token' });
      expect(result.status).toBe(200);
      ids.push(result.body.data.user.id);
      expect(result.body.data.user.role).toBe('MEMBER');
      const adminUser = await prisma.user.findUniqueOrThrow({ where: { id: admin } });
      verify.mockResolvedValue({
        email: adminUser.email,
        fullName: 'Admin',
        googleId: `${prefix}-admin-google`,
        authoritativeEmail: true,
      });
      expect(
        (await request(app).post('/api/v1/auth/google').send({ idToken: 'provider-token' })).status,
      ).toBe(403);
    } finally {
      verify.mockRestore();
    }
  });
  it('rate limits auth and rejects malformed Bearer tokens', async () => {
    expect(
      (await request(app).get('/api/v1/me').set('Authorization', 'Bearer invalid')).status,
    ).toBe(401);
    for (let i = 0; i < 10; i++)
      expect(
        (
          await request(app)
            .post('/api/v1/auth/login')
            .send({ email: 'absent@example.com', password: 'wrong' })
        ).status,
      ).toBe(401);
    const limited = await request(app)
      .post('/api/v1/auth/login')
      .send({ email: 'absent@example.com', password: 'wrong' });
    expect(limited.status).toBe(429);
    expect(limited.body.error.code).toBe('RATE_LIMIT_EXCEEDED');
    expect(limited.headers['retry-after']).toBeDefined();
  }, 45000);

  it('invalidates outstanding auth tokens when account credentials change', async () => {
    const id = await user('MEMBER');
    const pending = randomUUID() + randomUUID();
    await prisma.authToken.create({
      data: {
        userId: id,
        purpose: 'PASSWORD_RESET',
        tokenHash: hashToken(pending),
        expiresAt: new Date(Date.now() + 900_000),
      },
    });
    expect(
      (
        await request(app)
          .patch(`/api/v1/admin/customers/${id}`)
          .set(auth(admin))
          .send({ email: `${prefix}-updated@example.com`, reason: 'Email changed' })
      ).status,
    ).toBe(200);
    expect(
      (
        await request(app)
          .post('/api/v1/auth/reset-password')
          .send({ token: pending, password: 'Stolen123' })
      ).status,
    ).toBe(400);
    const next = randomUUID() + randomUUID();
    await prisma.authToken.create({
      data: {
        userId: id,
        purpose: 'PASSWORD_RESET',
        tokenHash: hashToken(next),
        expiresAt: new Date(Date.now() + 900_000),
      },
    });
    const current = await prisma.user.findUniqueOrThrow({ where: { id } });
    const currentToken = jwt.sign(
      { sub: id, tokenVersion: current.tokenVersion },
      env.JWT_ACCESS_SECRET,
    );
    expect(
      (
        await request(app)
          .post('/api/v1/auth/change-password')
          .set('Authorization', `Bearer ${currentToken}`)
          .send({ currentPassword: 'Password123', password: 'NewPassword123' })
      ).status,
    ).toBe(200);
    expect(
      (
        await request(app)
          .post('/api/v1/auth/reset-password')
          .send({ token: next, password: 'Stolen123' })
      ).status,
    ).toBe(400);
  });
  it('uses Railway X-Real-IP only when explicitly configured', async () => {
    const original = env.CLIENT_IP_SOURCE;
    try {
      env.CLIENT_IP_SOURCE = 'railway';
      for (let i = 0; i < 10; i++) {
        expect(
          (
            await request(app)
              .post('/api/v1/auth/login')
              .set('X-Real-IP', '198.51.100.10')
              .send({ email: 'absent@example.com', password: 'wrong' })
          ).status,
        ).toBe(401);
        expect(
          (
            await request(app)
              .post('/api/v1/auth/login')
              .set('X-Real-IP', '198.51.100.11')
              .send({ email: 'absent@example.com', password: 'wrong' })
          ).status,
        ).toBe(401);
      }
      expect(
        (
          await request(app)
            .post('/api/v1/auth/login')
            .set('X-Real-IP', '198.51.100.10')
            .send({ email: 'absent@example.com', password: 'wrong' })
        ).status,
      ).toBe(429);
      env.CLIENT_IP_SOURCE = 'socket';
      for (let i = 0; i < 10; i++)
        expect(
          (
            await request(app)
              .post('/api/v1/auth/login')
              .set('X-Real-IP', `192.0.2.${i + 1}`)
              .send({ email: 'absent@example.com', password: 'wrong' })
          ).status,
        ).toBe(401);
      expect(
        (
          await request(app)
            .post('/api/v1/auth/login')
            .set('X-Real-IP', '192.0.2.100')
            .send({ email: 'absent@example.com', password: 'wrong' })
        ).status,
      ).toBe(429);
    } finally {
      env.CLIENT_IP_SOURCE = original;
    }
  }, 90000);

  it('consumes a reset token atomically under simultaneous requests', async () => {
    const id = await user('MEMBER');
    const raw = randomUUID() + randomUUID();
    await prisma.authToken.create({
      data: {
        userId: id,
        tokenHash: hashToken(raw),
        purpose: 'PASSWORD_RESET',
        expiresAt: new Date(Date.now() + 900_000),
      },
    });
    const results = await Promise.all(
      [1, 2].map(() =>
        request(app)
          .post('/api/v1/auth/reset-password')
          .send({ token: raw, password: 'NewPassword123' }),
      ),
    );
    expect(results.map((r) => r.status).sort()).toEqual([200, 400]);
  });
  it('returns only the current MEMBER order history', async () => {
    const id = await user('MEMBER');
    const data = {
      customerName: 'Member',
      customerPhone: '0909123456',
      province: 'HCM',
      district: 'Q1',
      ward: 'P1',
      street: '1',
      shippingMethod: 'SPX_STANDARD' as const,
      subtotal: 1000,
      finalAmount: 1000,
      expiresAt: new Date(),
    };
    const own = await prisma.order.create({
      data: { ...data, orderCode: `${prefix}-own`, userId: member },
    });
    const other = await prisma.order.create({
      data: { ...data, orderCode: `${prefix}-other`, userId: id },
    });
    const result = await request(app).get('/api/v1/me/orders').set(auth(member));
    expect(result.status).toBe(200);
    expect(result.body.data.map((o: { id: string }) => o.id)).toContain(own.id);
    expect(result.body.data.map((o: { id: string }) => o.id)).not.toContain(other.id);
  });
  it.each(['email', 'password'])(
    'does not issue a stale reset token after concurrent %s changes',
    async (change) => {
      const id = await user('MEMBER');
      const originalUser = await prisma.user.findUniqueOrThrow({ where: { id } });
      let readObserved!: () => void;
      const read = new Promise<void>((resolve) => {
        readObserved = resolve;
      });
      const find = prisma.user.findUnique.bind(prisma.user);
      const observed = vi.spyOn(prisma.user, 'findUnique').mockImplementation(async (...args) => {
        const result = await find(...args);
        if (args[0].where.email === originalUser.email) readObserved();
        return result;
      });
      const mail = vi.spyOn(emailAdapter, 'sendEmail').mockResolvedValue(undefined);
      let pending!: Promise<void>;
      try {
        await prisma.$transaction(async (tx) => {
          await tx.$queryRaw`SELECT id FROM "User" WHERE id = ${id}::uuid FOR UPDATE`;
          pending = forgotPassword(originalUser.email);
          await read;
          await tx.user.update({
            where: { id },
            data: {
              ...(change === 'email'
                ? { email: `${prefix}-race-updated@example.com` }
                : { passwordHash: await bcrypt.hash('Changed123', 4) }),
              tokenVersion: { increment: 1 },
            },
          });
          await tx.authToken.deleteMany({ where: { userId: id, usedAt: null } });
        });
        await pending;
        expect(await prisma.authToken.count({ where: { userId: id, usedAt: null } })).toBe(0);
        expect(mail).not.toHaveBeenCalled();
      } finally {
        observed.mockRestore();
        prisma.user.findUnique = find;
        mail.mockRestore();
      }
    },
  );
  it('does not overwrite a Google link created after the existing-email lookup', async () => {
    const id = await user('MEMBER');
    const row = await prisma.user.findUniqueOrThrow({ where: { id } });
    const provider = vi.spyOn(googleAdapter, 'verifyGoogleIdToken').mockResolvedValue({
      email: row.email,
      fullName: 'Member',
      googleId: `${prefix}-new-link`,
      authoritativeEmail: true,
    });
    const find = prisma.user.findUnique.bind(prisma.user);
    const observed = vi.spyOn(prisma.user, 'findUnique').mockImplementation(async (...args) => {
      const result = await find(...args);
      if (args[0].where.email === row.email)
        await prisma.user.update({
          where: { id },
          data: { googleId: `${prefix}-concurrent-link`, tokenVersion: { increment: 1 } },
        });
      return result;
    });
    try {
      expect(
        (await request(app).post('/api/v1/auth/google').send({ idToken: 'provider-token' })).status,
      ).toBe(403);
      expect((await prisma.user.findUniqueOrThrow({ where: { id } })).googleId).toBe(
        `${prefix}-concurrent-link`,
      );
    } finally {
      observed.mockRestore();
      prisma.user.findUnique = find;
      provider.mockRestore();
    }
  });
  it('rejects a Google link revoked between linking and session reload', async () => {
    const id = await user('MEMBER');
    const row = await prisma.user.findUniqueOrThrow({ where: { id } });
    const provider = vi.spyOn(googleAdapter, 'verifyGoogleIdToken').mockResolvedValue({
      email: row.email,
      fullName: 'Member',
      googleId: `${prefix}-revoked-link`,
      authoritativeEmail: true,
    });
    const find = prisma.user.findUniqueOrThrow.bind(prisma.user);
    const observed = vi
      .spyOn(prisma.user, 'findUniqueOrThrow')
      .mockImplementation(async (...args) => {
        if (args[0].where.id === id)
          await prisma.user.update({
            where: { id },
            data: {
              email: `${prefix}-google-email-changed@example.com`,
              googleId: null,
              tokenVersion: { increment: 1 },
            },
          });
        return find(...args);
      });
    try {
      expect(
        (await request(app).post('/api/v1/auth/google').send({ idToken: 'provider-token' })).status,
      ).toBe(403);
    } finally {
      observed.mockRestore();
      prisma.user.findUniqueOrThrow = find;
      provider.mockRestore();
    }
  });
  it('protects the last active ADMIN under a database lock', async () => {
    const others = await prisma.user.findMany({
      where: { role: 'ADMIN', id: { not: admin }, isSuspended: false, isDeleted: false },
      select: { id: true },
    });
    await prisma.user.updateMany({
      where: { id: { in: others.map((u) => u.id) } },
      data: { isSuspended: true },
    });
    try {
      const result = await request(app)
        .patch(`/api/v1/admin/staff/${admin}`)
        .set(auth(admin))
        .send({ isSuspended: true, reason: 'Test last admin' });
      expect(result.status).toBe(400);
      expect(result.body.error.code).toBe('LAST_ADMIN_REQUIRED');
      expect((await prisma.user.findUniqueOrThrow({ where: { id: admin } })).isSuspended).toBe(
        false,
      );
    } finally {
      await prisma.user.updateMany({
        where: { id: { in: others.map((u) => u.id) } },
        data: { isSuspended: false },
      });
    }
  });
  it('rejects bcrypt passwords longer than 72 UTF8 bytes', async () => {
    expect(
      (
        await request(app)
          .post('/api/v1/auth/register')
          .send({
            email: `${prefix}-utf8@example.com`,
            fullName: 'Test',
            password: 'Aa1' + 'ế'.repeat(30),
          })
      ).status,
    ).toBe(400);
  });
  it('limits addresses atomically to three and checks replacement ownership', async () => {
    const address = {
      fullName: 'Member',
      phone: '0909123456',
      province: 'HCM',
      district: '1',
      ward: '1',
      street: '1',
    };
    const results = await Promise.all(
      Array.from({ length: 4 }, () =>
        request(app).post('/api/v1/me/addresses').set(auth(member)).send(address),
      ),
    );
    expect(results.filter((r) => r.status === 201)).toHaveLength(3);
    expect(results.find((r) => r.status === 400)?.body.error.code).toBe('ADDRESS_LIMIT_REACHED');
    const old = await prisma.address.findFirstOrThrow({ where: { userId: member } });
    expect(
      (
        await request(app)
          .post('/api/v1/me/addresses')
          .set(auth(member))
          .send({ ...address, replaceAddressId: old.id })
      ).status,
    ).toBe(201);
    expect(await prisma.address.count({ where: { userId: member } })).toBe(3);
    const current = await prisma.address.findFirstOrThrow({ where: { userId: member } });
    const outsider = await user('MEMBER');
    expect(
      (
        await request(app)
          .post('/api/v1/me/addresses')
          .set(auth(outsider))
          .send({ ...address, replaceAddressId: current.id })
      ).status,
    ).toBe(404);
    expect(await prisma.address.count({ where: { userId: member } })).toBe(3);
  });
  it('rejects duplicate lowercase emails and enforces password and phone rules', async () => {
    const data = {
      email: `${prefix}-MEMBER-2@EXAMPLE.COM`,
      fullName: 'Member',
      password: 'Password123',
    };
    expect((await request(app).post('/api/v1/auth/register').send(data)).status).toBe(409);
    expect(
      (
        await request(app)
          .post('/api/v1/auth/register')
          .send({ ...data, phone: '123' })
      ).status,
    ).toBe(400);
    expect(
      (
        await request(app)
          .post('/api/v1/auth/register')
          .send({ ...data, password: 'password' })
      ).status,
    ).toBe(400);
  });
  it('GET /auth/session returns 200 null for guests, profile for signed-in users, and clears stale cookies', async () => {
    const guest = await request(app).get('/api/v1/auth/session');
    expect(guest.status).toBe(200);
    expect(guest.headers['cache-control']).toBe('no-store, private');
    expect(guest.body).toEqual({ success: true, data: null });

    const stale = await request(app)
      .get('/api/v1/auth/session')
      .set('Cookie', ['accessToken=invalid.jwt.token']);
    expect(stale.status).toBe(200);
    expect(stale.body).toEqual({ success: true, data: null });
    expect(String(stale.headers['set-cookie'] ?? '')).toContain('accessToken=;');

    const signedIn = await request(app).get('/api/v1/auth/session').set(auth(member));
    expect(signedIn.status).toBe(200);
    expect(signedIn.body.success).toBe(true);
    expect(signedIn.body.data).toMatchObject({ id: member, role: 'MEMBER' });
  });
});
