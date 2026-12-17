import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import { afterEach, expect, it, vi } from 'vitest';
import { hashPassword, verifyPassword, signAccessToken } from '../src/lib/crypto';
import { sessionCookieOptions } from '../src/lib/cookies';
import { env } from '../src/config/env';

vi.mock('bcryptjs', () => ({ default: { hash: vi.fn(), compare: vi.fn() } }));
afterEach(() => vi.resetAllMocks());

it('shares six slots and twenty queued slots across bcrypt hash/compare and rejects excess load', async () => {
  const releases: Array<() => void> = [];
  let active = 0;
  let peak = 0;
  const work = () =>
    new Promise<any>((resolve) => {
      active++;
      peak = Math.max(peak, active);
      releases.push(() => {
        active--;
        resolve(true);
      });
    });
  vi.mocked(bcrypt.hash).mockImplementation(work);
  vi.mocked(bcrypt.compare).mockImplementation(work);
  const jobs = Array.from({ length: 26 }, (_, i) =>
    i % 2 ? hashPassword('Password123') : verifyPassword('Password123', 'hash'),
  );
  expect(active).toBe(6);
  await expect(hashPassword('overflow')).rejects.toMatchObject({
    statusCode: 503,
    code: 'SERVICE_BUSY',
  });
  for (let i = 0; i < 26; i++) {
    await vi.waitFor(() => expect(releases.length).toBeGreaterThan(0));
    releases.shift()!();
    await Promise.resolve();
  }
  await Promise.all(jobs);
  expect(peak).toBe(6);
  expect(active).toBe(0);
});

it('releases slots on bcrypt rejection and synchronous failure', async () => {
  vi.mocked(bcrypt.hash).mockImplementationOnce(() => {
    throw new Error('failed');
  });
  await expect(hashPassword('x')).rejects.toThrow('failed');
  vi.mocked(bcrypt.compare).mockRejectedValueOnce(new Error('rejected') as never);
  await expect(verifyPassword('x', 'hash')).rejects.toThrow('rejected');
  vi.mocked(bcrypt.hash).mockResolvedValue('hashed' as never);
  expect(await Promise.all(Array.from({ length: 26 }, () => hashPassword('x')))).toHaveLength(26);
});

it.each(['MEMBER', 'ADMIN', 'STAFF'] as const)(
  'uses the configured %s TTL in JWT and cookie',
  (role) => {
    const token = signAccessToken({ id: 'fixture', role, tokenVersion: 2 });
    const claims = jwt.verify(token, env.JWT_ACCESS_SECRET) as jwt.JwtPayload;
    const seconds = role === 'MEMBER' ? 7 * 86400 : 12 * 3600;
    expect(claims.exp! - claims.iat!).toBe(seconds);
    expect(sessionCookieOptions(token).maxAge).toBe(seconds * 1000);
  },
);
