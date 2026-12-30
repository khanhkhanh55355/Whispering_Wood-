import { randomUUID } from 'node:crypto';
import bcrypt from 'bcryptjs';
import request from 'supertest';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { prisma } from '../src/lib/prisma';
import { env } from '../src/config/env';
import { createApp } from '../src/app';
import { login } from '../src/services/auth.service';
import * as crypto from '../src/lib/crypto';
import * as mail from '../src/integrations/resend.adapter';
import { logger } from '../src/lib/logger';
import { authRateLimit } from '../src/middlewares/rateLimit.middleware';

const ids: string[] = [];
const original = { secret: env.TURNSTILE_SECRET_KEY, ip: env.CLIENT_IP_SOURCE };
beforeEach(() => {
  env.TURNSTILE_SECRET_KEY = 'test-turnstile';
  env.CLIENT_IP_SOURCE = 'railway';
  vi.spyOn(mail, 'sendEmail').mockResolvedValue(undefined);
  vi.spyOn(logger, 'error').mockImplementation(() => {});
  vi.stubGlobal(
    'fetch',
    vi.fn().mockImplementation(
      async () =>
        new Response(
          JSON.stringify({
            success: true,
            action: 'login',
            hostname: new URL(env.CORS_ORIGIN.split(',')[0]!).hostname,
          }),
          { status: 200 },
        ),
    ),
  );
});
afterEach(async () => {
  env.TURNSTILE_SECRET_KEY = original.secret;
  env.CLIENT_IP_SOURCE = original.ip;
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  await prisma.user.deleteMany({ where: { id: { in: ids } } });
  ids.length = 0;
});
async function fixture(role: 'MEMBER' | 'ADMIN' | 'STAFF' = 'MEMBER') {
  const row = await prisma.user.create({
    data: {
      email: `${randomUUID()}@example.com`,
      fullName: 'Login',
      role,
      passwordHash: await bcrypt.hash('Password123', 4),
    },
  });
  ids.push(row.id);
  return row;
}

it.each(['MEMBER', 'ADMIN', 'STAFF'] as const)(
  'requires adaptive login action after two failures for %s, before bcrypt',
  async (role) => {
    const user = await fixture(role);
    const ip = `198.51.100.${ids.length + (role === 'MEMBER' ? 10 : role === 'ADMIN' ? 20 : 30)}`;
    authRateLimit.resetKey(ip);
    const endpoint = role === 'MEMBER' ? '/api/v1/auth/login' : '/api/v1/auth/admin/login';
    const app = createApp();
    for (let i = 0; i < 2; i++) {
      const res = await request(app)
        .post(endpoint)
        .set('x-real-ip', ip)
        .send({ email: user.email, password: 'Wrong123' });
      expect(res.status).toBe(401);
    }
    expect((await prisma.user.findUniqueOrThrow({ where: { id: user.id } })).failedLoginCount).toBe(
      2,
    );
    const verify = vi.spyOn(crypto, 'verifyPassword');
    const challenge = await request(app)
      .post(endpoint)
      .set('x-real-ip', ip)
      .send({ email: user.email, password: 'Password123' });
    expect(challenge.status).toBe(403);
    expect(challenge.body.error.code).toBe('TURNSTILE_REQUIRED');
    expect(verify).not.toHaveBeenCalled();
    const accepted = await request(app)
      .post(endpoint)
      .set('x-real-ip', ip)
      .set('x-turnstile-token', 'valid-token')
      .send({ email: user.email, password: 'Password123' });
    expect(accepted.status).toBe(200);
    expect(accepted.headers['set-cookie'][0]).toContain(
      `Max-Age=${role === 'MEMBER' ? 604800 : 43200}`,
    );
    const call = vi.mocked(fetch).mock.calls[0]!;
    expect(String(call[1]?.body)).toContain('response=valid-token');
    expect(String(call[1]?.body)).toContain(`remoteip=${ip}`);
  },
);

it('counts failures across IPs for an account and across accounts for an IP', async () => {
  const a = await fixture();
  for (const ip of ['account-ip-a', 'account-ip-b'])
    await expect(login(a.email, 'Wrong123', { ip })).rejects.toMatchObject({
      code: 'AUTH_INVALID_CREDENTIALS',
    });
  await expect(login(a.email, 'Password123', { ip: 'account-ip-c' })).rejects.toMatchObject({
    code: 'TURNSTILE_REQUIRED',
  });
  const ip = randomUUID();
  for (let i = 0; i < 2; i++) {
    const other = await fixture();
    await expect(login(other.email, 'Wrong123', { ip })).rejects.toMatchObject({
      code: 'AUTH_INVALID_CREDENTIALS',
    });
  }
  await expect(login(`${randomUUID()}@missing.test`, 'Wrong123', { ip })).rejects.toMatchObject({
    code: 'TURNSTILE_REQUIRED',
  });
});

it('rejects invalid challenge actions and preserves the challenge on retry', async () => {
  const user = await fixture();
  const ip = randomUUID();
  for (let i = 0; i < 2; i++)
    await expect(login(user.email, 'Wrong123', { ip })).rejects.toMatchObject({
      code: 'AUTH_INVALID_CREDENTIALS',
    });
  vi.mocked(fetch).mockResolvedValue(
    new Response(JSON.stringify({ success: true, action: 'register', hostname: 'localhost' }), {
      status: 200,
    }),
  );
  await expect(
    login(user.email, 'Password123', { ip, turnstileToken: 'wrong-action' }),
  ).rejects.toMatchObject({ code: 'TURNSTILE_REJECTED' });
  await expect(login(user.email, 'Password123', { ip })).rejects.toMatchObject({
    code: 'TURNSTILE_REQUIRED',
  });
});

it.each(['ADMIN', 'STAFF'] as const)(
  'isolates hostile IP locks for %s, leaves another IP usable and caps alerts to one/hour',
  async (role) => {
    const user = await fixture(role);
    const ip = randomUUID();
    for (let i = 0; i < 5; i++)
      await expect(
        login(user.email, 'Wrong123', { ip, turnstileToken: 'valid', portal: 'admin' }),
      ).rejects.toMatchObject({ code: 'AUTH_INVALID_CREDENTIALS' });
    const locked = await prisma.user.findUniqueOrThrow({ where: { id: user.id } });
    expect(locked.failedLoginCount).toBe(5);
    expect(locked.loginLockedUntil).toBeNull();
    await expect(
      login(user.email, 'Password123', { ip, turnstileToken: 'valid', portal: 'admin' }),
    ).rejects.toMatchObject({ code: 'AUTH_INVALID_CREDENTIALS' });
    expect(
      (
        await login(user.email, 'Password123', {
          ip: randomUUID(),
          turnstileToken: 'valid',
          portal: 'admin',
        })
      ).user.id,
    ).toBe(user.id);
    const anotherIp = randomUUID();
    for (let i = 0; i < 5; i++)
      await expect(
        login(user.email, 'Wrong123', { ip: anotherIp, turnstileToken: 'valid', portal: 'admin' }),
      ).rejects.toMatchObject({ code: 'AUTH_INVALID_CREDENTIALS' });
    expect(
      vi.mocked(mail.sendEmail).mock.calls.filter(([type]) => type === 'SECURITY_ALERT'),
    ).toHaveLength(1);
  },
);

it('locks Member after five failures and expires both challenges and locks after fifteen minutes', async () => {
  const user = await fixture();
  const ip = randomUUID();
  const start = Date.now();
  for (let i = 0; i < 5; i++)
    await expect(
      login(user.email, 'Wrong123', { ip, turnstileToken: 'valid' }),
    ).rejects.toMatchObject({ code: 'AUTH_INVALID_CREDENTIALS' });
  expect(
    (await prisma.user.findUniqueOrThrow({ where: { id: user.id } })).loginLockedUntil!.getTime(),
  ).toBeGreaterThan(start);
  await expect(
    login(user.email, 'Password123', { ip: randomUUID(), turnstileToken: 'valid' }),
  ).rejects.toMatchObject({ code: 'AUTH_INVALID_CREDENTIALS' });
  // Mock Date only: Prisma/network timers continue to run normally.
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(new Date(Date.now() + 16 * 60000));
  try {
    const accepted = await login(user.email, 'Password123', { ip });
    expect(accepted.user.id).toBe(user.id);
    expect((await prisma.user.findUniqueOrThrow({ where: { id: user.id } })).failedLoginCount).toBe(
      0,
    );
  } finally {
    vi.useRealTimers();
  }
});
