import * as emailAdapter from '../src/integrations/resend.adapter';
import request from 'supertest';
import ExcelJS from 'exceljs';
import { randomUUID } from 'node:crypto';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { createApp } from '../src/app';
import { envSchema, env } from '../src/config/env';
import { buildSpreadsheet } from '../src/lib/excel';
import { logger } from '../src/lib/logger';
import * as crypto from '../src/lib/crypto';
import { login } from '../src/services/auth.service';
import { prisma } from '../src/lib/prisma';
import { authRateLimit } from '../src/middlewares/rateLimit.middleware';

afterEach(() => vi.restoreAllMocks());
describe('4A production security boundaries', () => {
  it('does not announce a successful internal login when the account is suspended', async () => {
    const user = await prisma.user.create({
      data: {
        email: `${randomUUID()}@example.com`,
        fullName: 'Suspended fixture',
        role: 'STAFF',
        isSuspended: true,
        passwordHash: await crypto.hashPassword('Password123'),
      },
    });
    const send = vi.spyOn(emailAdapter, 'sendEmail').mockResolvedValue(undefined);
    try {
      await expect(login(user.email, 'Password123')).rejects.toMatchObject({
        code: 'ACCOUNT_SUSPENDED',
      });
      expect(send).not.toHaveBeenCalled();
    } finally {
      await prisma.user.delete({ where: { id: user.id } });
    }
  });
  it('fails closed on missing anti-bot tokens before validation or side effects', async () => {
    const previous = env.TURNSTILE_SECRET_KEY;
    env.TURNSTILE_SECRET_KEY = 'test-secret';
    try {
      for (const route of [
        '/auth/register',
        '/auth/forgot-password',
        '/orders',
        '/support/live-chat/session',
      ]) {
        const response = await request(createApp()).post(`/api/v1${route}`).send({});
        expect(response.status).toBe(403);
        expect(response.body.error.code).toBe('TURNSTILE_REQUIRED');
      }
    } finally {
      env.TURNSTILE_SECRET_KEY = previous;
    }
  });
  it('returns cookie sessions without exposing JWTs to JavaScript and sets cookie lifetime', async () => {
    const user = await prisma.user.create({
      data: {
        email: `${randomUUID()}@example.com`,
        fullName: 'Security fixture',
        passwordHash: await crypto.hashPassword('Password123'),
      },
    });
    try {
      authRateLimit.resetKey('::ffff:127.0.0.1');
      const response = await request(createApp())
        .post('/api/v1/auth/login')
        .send({ email: user.email, password: 'Password123' });
      expect(response.status).toBe(200);
      expect(response.body.data.accessToken).toBeUndefined();
      expect(response.headers['set-cookie'][0]).toContain('Max-Age=604800');
      expect(response.headers['set-cookie'][0]).toContain('HttpOnly');
      expect(response.headers['set-cookie'][0]).toContain('SameSite=Lax');
    } finally {
      await prisma.user.delete({ where: { id: user.id } });
    }
  });
  it('locks internal accounts after repeated failures across IPs without skipping bcrypt', async () => {
    const user = await prisma.user.create({
      data: {
        email: `${randomUUID()}@example.com`,
        fullName: 'Internal fixture',
        role: 'STAFF',
        passwordHash: await crypto.hashPassword('Password123'),
      },
    });
    try {
      for (let n = 0; n < 5; n++)
        await expect(login(user.email, 'WrongPassword123')).rejects.toMatchObject({
          code: 'AUTH_INVALID_CREDENTIALS',
        });
      await expect(login(user.email, 'Password123')).rejects.toMatchObject({
        code: 'AUTH_INVALID_CREDENTIALS',
      });
    } finally {
      await prisma.user.delete({ where: { id: user.id } });
    }
  }, 30000);
  it.each(['xlsx', 'csv'] as const)(
    'neutralizes formula text in %s while preserving numeric values',
    async (format) => {
      const file = await buildSpreadsheet(
        ['sku', 'price'],
        [
          { sku: '=1+1', price: -10 },
          { sku: '  @SUM(A1)', price: 20 },
        ],
        format,
      );
      const book = new ExcelJS.Workbook();
      const sheet =
        format === 'xlsx'
          ? (await book.xlsx.load(file as unknown as ExcelJS.Buffer)).worksheets[0]!
          : await book.csv.read(require('node:stream').Readable.from(file));
      expect(sheet.getCell('A2').value).toBe("'=1+1");
      expect(sheet.getCell('A3').value).toBe("'  @SUM(A1)");
      expect(Number(sheet.getCell('B2').value)).toBe(-10);
    },
  );
  it('requires HTTPS origins, SSL database and Turnstile/preset configuration in production', () => {
    const result = envSchema.safeParse({
      ...env,
      NODE_ENV: 'production',
      JWT_ACCESS_SECRET: 'a'.repeat(40),
      SEPAY_WEBHOOK_SECRET: 'b'.repeat(40),
      SEPAY_ACCOUNT_NUMBER: '123456789',
      CORS_ORIGIN: 'http://shop.example',
      DATABASE_URL: 'postgresql://localhost/db',
    });
    expect(result.success).toBe(false);
    if (!result.success)
      expect(result.error.issues.map((i) => i.path[0])).toEqual(
        expect.arrayContaining([
          'CORS_ORIGIN',
          'DATABASE_URL',
          'TURNSTILE_SECRET_KEY',
          'CLOUDINARY_UPLOAD_PRESET',
        ]),
      );
  });
  it('rejects cookie mutations without a trusted origin and assigns a request id even on errors', async () => {
    const app = createApp();
    const denied = await request(app)
      .post('/api/v1/auth/logout')
      .set('Cookie', 'accessToken=invalid');
    expect(denied.status).toBe(403);
    expect(denied.body.error.code).toBe('CSRF_ORIGIN_REJECTED');
    expect(denied.headers['x-request-id']).toMatch(/^[a-f0-9-]{36}$/);
    const allowed = await request(app)
      .post('/api/v1/auth/logout')
      .set('Cookie', 'accessToken=invalid')
      .set('Origin', env.CORS_ORIGIN.split(',')[0]!.trim());
    expect(allowed.status).toBe(401);
  });
  it('uses bcrypt on unknown emails too', async () => {
    const compare = vi.spyOn(crypto, 'verifyPassword');
    await expect(login(`${randomUUID()}@example.com`, 'Password123')).rejects.toMatchObject({
      code: 'AUTH_INVALID_CREDENTIALS',
    });
    expect(compare).toHaveBeenCalledTimes(1);
    expect(compare.mock.calls[0]![1]).toMatch(/^\$2[aby]\$12\$/);
  });
  it('logs only allowlisted context and never free-form PII or error messages', () => {
    const out = vi.spyOn(console, 'error').mockImplementation(() => {});
    (logger.error as (...args: unknown[]) => void)('request_failed', {
      requestId: 'safe-id',
      method: 'POST',
      path: '/api/v1/orders',
      statusCode: 500,
      errorCode: 'INTERNAL_SERVER_ERROR',
      password: 'Secret123',
      email: 'private@example.com',
      cause: new Error('private@example.com'),
    });
    const line = JSON.parse(String(out.mock.calls[0]![0]));
    expect(line.requestId).toBe('safe-id');
    expect(line.statusCode).toBe(500);
    expect(JSON.stringify(line)).not.toContain('Secret123');
    expect(JSON.stringify(line)).not.toContain('private@example.com');
  });
});
