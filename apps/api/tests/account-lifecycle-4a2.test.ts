import { cleanupAuditLogs } from './helpers/audit-cleanup';
import { randomUUID } from 'node:crypto';
import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import request from 'supertest';
import type { OrderStatus, Prisma } from '@prisma/client';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { prisma } from '../src/lib/prisma';
import { env } from '../src/config/env';
import { createApp } from '../src/app';
import { signAccessToken, hashToken } from '../src/lib/crypto';
import { canonicalEmail } from '../src/lib/canonical';
import { register, googleLogin, forgotPassword, consumeToken } from '../src/services/auth.service';
import { updateProfile, deleteAccount } from '../src/services/me.service';
import { claimGuestOrderAccount } from '../src/services/orders.service';
import { purgeScheduledAccountDeletions } from '../src/jobs/purge-deleted-accounts.job';
import * as google from '../src/integrations/google-oauth.adapter';
import * as email from '../src/integrations/resend.adapter';
import { logger } from '../src/lib/logger';
import { authRateLimit } from '../src/middlewares/rateLimit.middleware';

const users: string[] = [];
const orders: string[] = [];
beforeEach(() => {
  vi.spyOn(email, 'sendEmail').mockResolvedValue(undefined);
  vi.spyOn(logger, 'error').mockImplementation(() => {});
  authRateLimit.resetKey('::ffff:127.0.0.1');
});
afterEach(async () => {
  vi.restoreAllMocks();
  await prisma.supportConversation.deleteMany({
    where: { OR: [{ userId: { in: users } }, { orderId: { in: orders } }] },
  });
  await prisma.order.deleteMany({ where: { id: { in: orders } } });
  await prisma.authToken.deleteMany({ where: { userId: { in: users } } });
  await cleanupAuditLogs({ actorId: { in: users } });
  await prisma.user.deleteMany({ where: { id: { in: users } } });
  users.length = 0;
  orders.length = 0;
});
async function user(data: Partial<Prisma.UserCreateInput> = {}) {
  const row = await prisma.user.create({
    data: {
      email: `${randomUUID()}@example.com`,
      fullName: 'Lifecycle',
      passwordHash: await bcrypt.hash('Password123', 4),
      ...data,
    },
  });
  users.push(row.id);
  return row;
}
async function order(
  userId: string | null,
  status: OrderStatus = 'PAID',
  customerEmail = `${randomUUID()}@gmail.com`,
) {
  const row = await prisma.order.create({
    data: {
      userId,
      orderCode: randomUUID(),
      customerEmail,
      customerName: 'Fixture',
      customerPhone: '0909123456',
      province: 'HCM',
      district: '1',
      ward: '1',
      street: 'Forest',
      shippingMethod: 'SPX_STANDARD',
      status,
      paymentStatus: 'PAID',
      subtotal: 1000,
      finalAmount: 1000,
      expiresAt: new Date(),
    },
  });
  orders.push(row.id);
  return row;
}

it('registers a canonical identity and sends verification only after commit', async () => {
  const address = `A.${randomUUID().replace(/-/g, '')}+tag@googlemail.com`.toLowerCase();
  vi.mocked(email.sendEmail).mockImplementation(async (type, recipient) => {
    expect(type).toBe('AUTH_VERIFY');
    expect(await prisma.user.findUnique({ where: { email: recipient } })).not.toBeNull();
  });
  const result = await register({ email: address, fullName: 'New user', password: 'Password123' });
  users.push(result.id);
  expect((await prisma.user.findUniqueOrThrow({ where: { id: result.id } })).canonicalEmail).toBe(
    canonicalEmail(address),
  );
  expect(result.emailVerifiedAt).toBeNull();
});

it('claims a paid guest order without trusting its email and creates a usable 24h verification token after commit', async () => {
  const row = await order(null, 'PAID', `A.${randomUUID()}+tag@gmail.com`);
  const token = jwt.sign({}, env.JWT_ACCESS_SECRET, { subject: row.id, audience: 'guest-order' });
  vi.mocked(email.sendEmail).mockImplementation(async (_type, recipient) => {
    const saved = await prisma.user.findUniqueOrThrow({ where: { email: recipient } });
    expect(saved.emailVerifiedAt).toBeNull();
    expect((await prisma.order.findUniqueOrThrow({ where: { id: row.id } })).userId).toBe(saved.id);
  });
  const result = await claimGuestOrderAccount(row.orderCode, 'Password123', token);
  users.push(result.user.id);
  expect(result.emailVerificationSent).toBe(true);
  expect(result.user.emailVerifiedAt).toBeNull();
  const saved = await prisma.user.findUniqueOrThrow({ where: { id: result.user.id } });
  expect(saved.canonicalEmail).toBe(canonicalEmail(row.customerEmail!));
  const raw = new URL(String(vi.mocked(email.sendEmail).mock.calls[0]![2].link)).searchParams.get(
    'verifyToken',
  )!;
  const auth = await prisma.authToken.findUniqueOrThrow({ where: { tokenHash: hashToken(raw) } });
  expect(auth.purpose).toBe('EMAIL_VERIFY');
  expect(auth.expiresAt.getTime() - auth.createdAt.getTime()).toBeGreaterThan(86400_000 - 2000);
  await consumeToken(raw, 'EMAIL_VERIFY');
  expect(
    (await prisma.user.findUniqueOrThrow({ where: { id: saved.id } })).emailVerifiedAt,
  ).not.toBeNull();
});

it.each([false, true])(
  'links Google atomically, revokes sessions and protects prior credentials (verified=%s)',
  async (verified) => {
    const row = await user({ emailVerifiedAt: verified ? new Date() : null });
    const oldSession = signAccessToken(row);
    for (const purpose of ['EMAIL_VERIFY', 'PASSWORD_RESET'])
      await prisma.authToken.create({
        data: {
          userId: row.id,
          tokenHash: randomUUID(),
          purpose,
          expiresAt: new Date(Date.now() + 60000),
        },
      });
    vi.spyOn(google, 'verifyGoogleIdToken').mockResolvedValue({
      googleId: randomUUID(),
      email: row.email,
      fullName: 'Google',
      authoritativeEmail: true,
    });
    const result = await googleLogin('provider-token');
    const saved = await prisma.user.findUniqueOrThrow({ where: { id: row.id } });
    expect(saved.tokenVersion).toBe(1);
    expect(saved.emailVerifiedAt).not.toBeNull();
    expect(saved.passwordHash).toBe(verified ? row.passwordHash : null);
    expect(await prisma.authToken.count({ where: { userId: row.id, usedAt: null } })).toBe(
      verified ? 2 : 0,
    );
    expect(
      (await request(createApp()).get('/api/v1/me').set('Authorization', `Bearer ${oldSession}`))
        .status,
    ).toBe(401);
    expect(
      (
        await request(createApp())
          .get('/api/v1/me')
          .set('Authorization', `Bearer ${result.accessToken}`)
      ).status,
    ).toBe(200);
    expect(
      vi.mocked(email.sendEmail).mock.calls.filter(([type]) => type === 'SECURITY_ALERT'),
    ).toHaveLength(verified ? 1 : 0);
  },
);

it('stores a canonical identity for new Google users', async () => {
  const address = `a.b${randomUUID()}+tag@googlemail.com`;
  vi.spyOn(google, 'verifyGoogleIdToken').mockResolvedValue({
    googleId: randomUUID(),
    email: address,
    fullName: 'Google',
    authoritativeEmail: true,
  });
  const result = await googleLogin('provider-token');
  users.push(result.user.id);
  expect(
    (await prisma.user.findUniqueOrThrow({ where: { id: result.user.id } })).canonicalEmail,
  ).toBe(canonicalEmail(address));
});

it('serializes reset requests, suppresses repeated/used reset tokens for 90 seconds and backfills canonical email', async () => {
  const row = await user({ email: `a.b${randomUUID()}+tag@gmail.com` });
  await Promise.all(Array.from({ length: 3 }, () => forgotPassword(row.email)));
  expect(vi.mocked(email.sendEmail)).toHaveBeenCalledTimes(1);
  const reset = await prisma.authToken.findFirstOrThrow({
    where: { userId: row.id, purpose: 'PASSWORD_RESET' },
  });
  expect(await prisma.authToken.count({ where: { userId: row.id } })).toBe(1);
  expect((await prisma.user.findUniqueOrThrow({ where: { id: row.id } })).canonicalEmail).toBe(
    canonicalEmail(row.email),
  );
  await prisma.authToken.update({ where: { id: reset.id }, data: { usedAt: new Date() } });
  await forgotPassword(row.email);
  expect(vi.mocked(email.sendEmail)).toHaveBeenCalledTimes(1);
  await prisma.authToken.update({
    where: { id: reset.id },
    data: { createdAt: new Date(Date.now() - 91_000) },
  });
  await forgotPassword(row.email);
  expect(vi.mocked(email.sendEmail)).toHaveBeenCalledTimes(2);
});

it('allows birthday once, accepts the same day, rejects changes/null and serializes concurrent first writes', async () => {
  const row = await user();
  const a = new Date('1990-01-01');
  const b = new Date('1991-01-01');
  const outcomes = await Promise.allSettled([
    updateProfile(row.id, { birthday: a }),
    updateProfile(row.id, { birthday: b }),
  ]);
  expect(outcomes.filter((r) => r.status === 'fulfilled')).toHaveLength(1);
  expect((outcomes.find((r) => r.status === 'rejected') as PromiseRejectedResult).reason.code).toBe(
    'BIRTHDAY_LOCKED',
  );
  const saved = await prisma.user.findUniqueOrThrow({ where: { id: row.id } });
  await expect(
    updateProfile(row.id, { birthday: saved.birthday!, fullName: 'Same day' }),
  ).resolves.toMatchObject({ fullName: 'Same day' });
  await expect(updateProfile(row.id, { birthday: null })).rejects.toMatchObject({
    code: 'BIRTHDAY_LOCKED',
    statusCode: 400,
  });
});

it.each([
  'PENDING_PAYMENT',
  'PENDING_RECONCILE',
  'PAID',
  'CONFIRMED',
  'WAITING_RESTOCK',
  'PACKING',
  'SHIPPING',
] as const)('blocks deletion and purge with %s orders', async (status) => {
  const row = await user();
  await order(row.id, status);
  await expect(deleteAccount(row, 'Password123')).rejects.toMatchObject({
    statusCode: 409,
    code: 'ACCOUNT_HAS_ACTIVE_ORDERS',
  });
  await prisma.user.update({
    where: { id: row.id },
    data: { deletionScheduledAt: new Date(Date.now() - 1000) },
  });
  await purgeScheduledAccountDeletions();
  expect((await prisma.user.findUniqueOrThrow({ where: { id: row.id } })).isDeleted).toBe(false);
});

it.each(['OPEN', 'IN_PROGRESS'] as const)(
  'blocks deletion/purge for %s tickets linked through an order even without ticket userId',
  async (status) => {
    const row = await user();
    const savedOrder = await order(row.id, 'COMPLETED');
    await prisma.supportConversation.create({
      data: { type: 'ORDER_TICKET', status, orderId: savedOrder.id },
    });
    await expect(deleteAccount(row, 'Password123')).rejects.toMatchObject({
      code: 'ACCOUNT_HAS_ACTIVE_ORDERS',
    });
    await prisma.user.update({
      where: { id: row.id },
      data: { deletionScheduledAt: new Date(Date.now() - 1000) },
    });
    await purgeScheduledAccountDeletions();
    expect((await prisma.user.findUniqueOrThrow({ where: { id: row.id } })).isDeleted).toBe(false);
  },
);

it('blocks deletion/purge for negative points and permits purge after the debt is resolved', async () => {
  const row = await user({ availablePoints: -1, canonicalEmail: 'private@example.com' });
  await expect(deleteAccount(row, 'Password123')).rejects.toMatchObject({
    code: 'ACCOUNT_NEGATIVE_POINTS',
  });
  await prisma.user.update({
    where: { id: row.id },
    data: { deletionScheduledAt: new Date(Date.now() - 1000) },
  });
  await purgeScheduledAccountDeletions();
  expect((await prisma.user.findUniqueOrThrow({ where: { id: row.id } })).isDeleted).toBe(false);
  await prisma.user.update({ where: { id: row.id }, data: { availablePoints: 0 } });
  await purgeScheduledAccountDeletions();
  const purged = await prisma.user.findUniqueOrThrow({ where: { id: row.id } });
  expect(purged.isDeleted).toBe(true);
  expect(purged.canonicalEmail).toBeNull();
});

it('requires the same Google identity to delete a passwordless account and clears the complete cookie', async () => {
  const row = await user({ passwordHash: null, googleId: randomUUID() });
  const provider = vi.spyOn(google, 'verifyGoogleIdToken').mockResolvedValue({
    googleId: 'other',
    email: row.email,
    fullName: 'Other',
    authoritativeEmail: true,
  });
  const app = createApp();
  const call = (body: object) =>
    request(app)
      .post('/api/v1/me/delete-account')
      .set('Authorization', `Bearer ${signAccessToken(row)}`)
      .send(body);
  expect((await call({})).status).toBe(400);
  expect((await call({ password: 'Password123' })).status).toBe(401);
  expect((await call({ googleIdToken: 'other-token' })).status).toBe(401);
  provider.mockResolvedValue({
    googleId: row.googleId!,
    email: row.email,
    fullName: 'Owner',
    authoritativeEmail: true,
  });
  const response = await call({ googleIdToken: 'owner-token' });
  expect(response.status).toBe(200);
  const cookie = response.headers['set-cookie'][0];
  expect(cookie).toContain('Path=/');
  expect(cookie).toContain('HttpOnly');
  expect(cookie).toContain('SameSite=Lax');
  expect((await prisma.user.findUniqueOrThrow({ where: { id: row.id } })).tokenVersion).toBe(1);
});

it('prunes only tokens older than 30 days which are used or expired', async () => {
  const row = await user();
  const now = new Date();
  const old = new Date(now.getTime() - 31 * 86400_000);
  const expired = new Date(now.getTime() - 1000);
  const future = new Date(now.getTime() + 86400_000);
  const fixtures = [
    { createdAt: old, expiresAt: expired, usedAt: null },
    { createdAt: old, expiresAt: future, usedAt: now },
    { createdAt: old, expiresAt: future, usedAt: null },
    { createdAt: now, expiresAt: expired, usedAt: now },
  ];
  for (const fixture of fixtures)
    await prisma.authToken.create({
      data: { userId: row.id, tokenHash: randomUUID(), purpose: 'PASSWORD_RESET', ...fixture },
    });
  await purgeScheduledAccountDeletions(now);
  const remaining = await prisma.authToken.findMany({ where: { userId: row.id } });
  expect(remaining).toHaveLength(2);
  expect(
    remaining.some((token) => token.createdAt.getTime() === old.getTime() && token.usedAt === null),
  ).toBe(true);
});
