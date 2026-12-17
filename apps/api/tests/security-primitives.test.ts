import express from 'express';
import request from 'supertest';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { canonicalEmail, sanitizeSearchQuery } from '../src/lib/canonical';
import { env, envSchema } from '../src/config/env';
import { createApp } from '../src/app';
import {
  csrfProtection,
  inputSanitizer,
  noStorePii,
  originVerify,
} from '../src/middlewares/security.middleware';
import { errorMiddleware } from '../src/middlewares/error.middleware';
import { logger } from '../src/lib/logger';
import { globalRateLimit } from '../src/middlewares/rateLimit.middleware';

const original = { mode: env.NODE_ENV, secret: env.ORIGIN_VERIFY_SECRET };
afterEach(() => {
  env.NODE_ENV = original.mode;
  env.ORIGIN_VERIFY_SECRET = original.secret;
  vi.restoreAllMocks();
});

describe('4A2 canonical primitives', () => {
  it.each([
    [' A.B+tag@GMAIL.com ', 'ab@gmail.com'],
    ['A.B+tag@googlemail.com', 'ab@gmail.com'],
    ['A.B+tag@example.com', 'a.b+tag@example.com'],
    ['A.B+tag@gmail.com.evil.test', 'a.b+tag@gmail.com.evil.test'],
  ])('normalizes %s without modifying unrelated domains', (input, expected) => {
    expect(canonicalEmail(input)).toBe(expected);
    expect(canonicalEmail(canonicalEmail(input))).toBe(expected);
  });
  it('limits search and ignores wildcard-only searches', () => {
    for (const q of ['', '  %___% ', ' % _ % ']) expect(sanitizeSearchQuery(q)).toBe('');
    expect(sanitizeSearchQuery('a'.repeat(101))).toHaveLength(100);
    expect(sanitizeSearchQuery('  tarot_%  ')).toBe('tarot_%');
  });
  it('defaults staff TTL and validates optional origin secret', () => {
    const input = {
      DATABASE_URL: 'postgresql://localhost/test',
      JWT_ACCESS_SECRET: 'a'.repeat(32),
    };
    expect(envSchema.parse(input).JWT_STAFF_EXPIRES_IN).toBe('12h');
    expect(envSchema.safeParse({ ...input, JWT_STAFF_EXPIRES_IN: 'invalid' }).success).toBe(false);
    expect(envSchema.safeParse({ ...input, ORIGIN_VERIFY_SECRET: '' }).success).toBe(false);
  });
});

function sanitizerApp() {
  const app = express();
  app.use(express.json(), inputSanitizer);
  app.use((req, res) => res.json({ body: req.body, query: req.query }));
  app.use(errorMiddleware);
  return app;
}
function nested(levels: number): unknown {
  let value: unknown = 'leaf';
  for (let i = 0; i < levels; i++) value = i % 2 ? [value] : { child: value };
  return value;
}

describe('4A2 HTTP input sanitizer', () => {
  it('strips all bidi controls recursively, including keys and query values', async () => {
    const res = await request(sanitizerApp())
      .post('/?q=a%E2%80%AEb')
      .send({
        'x\u202A': ['a\u202Bb\u202Cc\u202Dd\u202Ee\u2066f\u2067g\u2068h\u2069'],
        keep: 'Tiếng Việt 中文',
      });
    expect(res.status).toBe(200);
    expect(res.body).toEqual({
      body: { x: ['abcdefgh'], keep: 'Tiếng Việt 中文' },
      query: { q: 'ab' },
    });
  });
  it.each([{ a: ['\u0000'] }, { ['x\u0000']: 'value' }])(
    'rejects null bytes in nested values or keys',
    async (body) => {
      const res = await request(sanitizerApp()).post('/').send(body);
      expect(res.status).toBe(400);
      expect(res.body.error.code).toBe('INPUT_NULL_BYTE');
    },
  );
  it('rejects null bytes in query keys and values', async () => {
    for (const url of ['/?q=%00', '/?x%00=value'])
      expect((await request(sanitizerApp()).get(url)).status).toBe(400);
  });
  it('accepts ten container levels and rejects eleven, including arrays', async () => {
    expect(
      (
        await request(sanitizerApp())
          .post('/')
          .send(nested(10) as object)
      ).status,
    ).toBe(200);
    const res = await request(sanitizerApp())
      .post('/')
      .send(nested(11) as object);
    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe('JSON_DEPTH_EXCEEDED');
  });
  it('rejects collisions after cleaning keys and handles prototype names safely', async () => {
    expect((await request(sanitizerApp()).post('/').send({ a: 1, 'a\u202E': 2 })).status).toBe(400);
    const res = await request(sanitizerApp())
      .post('/')
      .type('json')
      .send('{"__proto__":{"polluted":true}}');
    expect(res.status).toBe(200);
    expect(Object.prototype).not.toHaveProperty('polluted');
  });
});

describe('4A2 HTTP boundaries', () => {
  it('checks production origin secrets, length mismatches and exact exemptions', async () => {
    env.NODE_ENV = 'production';
    env.ORIGIN_VERIFY_SECRET = 'secret-🌲';
    const app = express();
    app.use(originVerify);
    app.use((_req, res) => res.sendStatus(204));
    app.use(errorMiddleware);
    for (const value of [undefined, 'short', 'secret-xxx']) {
      const req = request(app).get('/api/v1/products');
      if (value) req.set('x-origin-verify', value);
      expect((await req).status).toBe(403);
    }
    env.ORIGIN_VERIFY_SECRET = 'test-origin-secret';
    expect(
      (await request(app).get('/api/v1/products').set('x-origin-verify', 'test-origin-secret'))
        .status,
    ).toBe(204);
    for (const path of ['/api/v1/health', '/api/v1/webhooks/sepay'])
      expect((await request(app).post(path)).status).toBe(204);
    expect((await request(app).get('/api/v1/health/extra')).status).toBe(403);
    env.ORIGIN_VERIFY_SECRET = undefined;
    expect((await request(app).get('/api/v1/products')).status).toBe(204);
    env.NODE_ENV = 'test';
    env.ORIGIN_VERIFY_SECRET = 'configured';
    expect((await request(app).get('/api/v1/products')).status).toBe(204);
  });
  it('blocks cross-site writes even without cookies and exempts only SEPay', async () => {
    const app = express();
    app.use(csrfProtection);
    app.use((_req, res) => res.sendStatus(204));
    app.use(errorMiddleware);
    for (const method of ['post', 'put', 'patch', 'delete'] as const) {
      expect(
        (
          await request(app)
            [method]('/api/v1/orders')
            .set('sec-fetch-site', 'cross-site')
            .set('Origin', env.CORS_ORIGIN.split(',')[0])
        ).status,
      ).toBe(403);
    }
    expect(
      (await request(app).get('/api/v1/products').set('sec-fetch-site', 'cross-site')).status,
    ).toBe(204);
    expect(
      (await request(app).post('/api/v1/webhooks/sepay').set('sec-fetch-site', 'cross-site'))
        .status,
    ).toBe(204);
  });
  it.each(['me', 'orders', 'auth', 'support', 'staff', 'admin'])(
    'prevents caching of %s and its error responses',
    async (prefix) => {
      const app = express();
      app.use(noStorePii);
      app.use((_req, res) => res.sendStatus(401));
      for (const suffix of ['', '/child']) {
        const res = await request(app).get(`/api/v1/${prefix}${suffix}`);
        expect(res.headers['cache-control']).toBe('no-store, private');
      }
      expect(
        (await request(app).get(`/api/v1/${prefix}-public`)).headers['cache-control'],
      ).toBeUndefined();
    },
  );
  it('wires JSON limits and sanitization into the real API app', async () => {
    vi.spyOn(logger, 'error').mockImplementation(() => {});
    globalRateLimit.resetKey('::ffff:127.0.0.1');
    const app = createApp();
    const payload = { text: 'a'.repeat(270 * 1024) };
    const general = await request(app).post('/api/v1/orders').send(payload);
    expect(general.status).toBe(413);
    expect(general.headers['cache-control']).toBe('no-store, private');
    for (const path of [
      '/api/v1/admin/policies',
      '/api/v1/admin/products',
      '/api/v1/admin/products/id',
    ]) {
      expect((await request(app).post(path).send(payload)).status).not.toBe(413);
      expect(
        (
          await request(app)
            .post(path)
            .send({ text: 'a'.repeat(2 * 1024 * 1024) })
        ).status,
      ).toBe(413);
    }
    expect((await request(app).post('/api/v1/admin/products-extra').send(payload)).status).toBe(
      413,
    );
    expect((await request(app).get('/api/v1/products?q=%00')).status).toBe(400);
  });
});
