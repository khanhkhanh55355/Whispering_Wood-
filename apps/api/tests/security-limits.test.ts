import { logger } from '../src/lib/logger';
import request from 'supertest';
import { describe, expect, it, beforeEach, afterEach, vi } from 'vitest';
import { createApp } from '../src/app';
import { requestClientIp, globalRateLimit } from '../src/middlewares/rateLimit.middleware';
import { env } from '../src/config/env';
import type { Request } from 'express';
describe('Operational request limits', () => {
  beforeEach(() => {
    vi.spyOn(logger, 'error').mockImplementation(() => {});
    globalRateLimit.resetKey('::ffff:127.0.0.1');
  });
  afterEach(() => vi.restoreAllMocks());
  it('uses the last trusted proxy hop rather than the spoofable first forwarded address', () => {
    const original = env.CLIENT_IP_SOURCE;
    env.CLIENT_IP_SOURCE = 'proxy' as typeof original;
    try {
      expect(
        requestClientIp({
          get: () => '1.2.3.4, 203.0.113.7',
          socket: { remoteAddress: '127.0.0.1' },
        } as unknown as Request),
      ).toBe('203.0.113.7');
    } finally {
      env.CLIENT_IP_SOURCE = original;
    }
  });
  it('rate limits voucher probing before processing the body', async () => {
    const app = createApp();
    let response;
    for (let i = 0; i < 61; i++)
      response = await request(app).post('/api/v1/orders/preview').send({});
    expect(response!.status).toBe(429);
    expect(response!.headers['retry-after']).toBeDefined();
  }, 30000);
});

it.each([
  ['/api/v1/orders', 20],
  ['/api/v1/webhooks/sepay', 120],
  ['/api/v1/products/11111111-1111-4111-8111-111111111111/reviews', 5],
] as const)(
  'applies a dedicated limit at %s',
  async (path, count) => {
    const app = createApp();
    let response;
    for (let i = 0; i <= count; i++) response = await request(app).post(path).send({});
    expect(response!.status).toBe(429);
    expect(response!.headers['ratelimit-policy']).toBe(`${count};w=60`);
  },
  30000,
);

it('enforces the global API ceiling even on unmatched endpoints', async () => {
  globalRateLimit.resetKey('::ffff:127.0.0.1');
  const app = createApp();
  let response;
  for (let i = 0; i <= 600; i++) response = await request(app).get('/api/v1/no-such-endpoint');
  expect(response!.status).toBe(429);
  expect(response!.headers['ratelimit-policy']).toBe('600;w=60');
  const oversized = await request(app)
    .post('/api/v1/no-such-endpoint')
    .send({ noise: 'x'.repeat(2 * 1024 * 1024 + 100) });
  expect(oversized.status).toBe(429);
}, 30000);
