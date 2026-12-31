import { cleanupAuditLogs } from './helpers/audit-cleanup';
import { randomUUID } from 'node:crypto';
import request from 'supertest';
import { describe, it, expect, vi } from 'vitest';
import { createApp } from '../src/app';
import { env } from '../src/config/env';
import { prisma } from '../src/lib/prisma';
import { hashPassword, hashToken, signAccessToken } from '../src/lib/crypto';
import {
  base32Decode,
  base32Encode,
  decryptTotpSecret,
  encryptTotpSecret,
  generateTotpForStep,
  totpStepForTime,
  verifyTotpCode,
} from '../src/lib/totp';

function extractCookie(res: request.Response): string {
  const raw = res.headers['set-cookie'];
  const list = Array.isArray(raw) ? raw : raw ? [raw] : [];
  const tokenCookie = list.find((c) => c.startsWith('accessToken='));
  expect(tokenCookie).toBeTruthy();
  return tokenCookie!.split(';')[0]!;
}

describe('ERP TOTP 2FA, hashed guestSessionToken, and PostgreSQL RLS', () => {
  it('verifies RFC 6238 TOTP primitives, replay protection, and AES-256-GCM encryption', () => {
    const raw = Buffer.from('12345678901234567890', 'utf8');
    const encoded = base32Encode(raw);
    expect(base32Decode(encoded).equals(raw)).toBe(true);
    // RFC 6238 SHA-1 test vector at T = 59s -> step = 1 -> 287082 (6 digits of 94287082)
    expect(generateTotpForStep(encoded, 1)).toBe('287082');

    const nowMs = Date.now();
    const step = totpStepForTime(nowMs);
    const code = generateTotpForStep(encoded, step);
    expect(verifyTotpCode(encoded, code, { nowMs })).toEqual({ valid: true, step });
    expect(verifyTotpCode(encoded, code, { nowMs, lastUsedStep: step })).toEqual({
      valid: false,
      step: null,
    });
    expect(verifyTotpCode(encoded, '000000', { nowMs, lastUsedStep: step + 2 })).toEqual({
      valid: false,
      step: null,
    });

    const enc1 = encryptTotpSecret(encoded);
    const enc2 = encryptTotpSecret(encoded);
    expect(enc1).not.toBe(enc2);
    expect(enc1.startsWith('v1:')).toBe(true);
    expect(enc1).not.toContain(encoded);
    expect(decryptTotpSecret(enc1)).toBe(encoded);
    expect(() => decryptTotpSecret(`${enc1.slice(0, -2)}ff`)).toThrow();
  });

  it('enforces full TOTP 2FA lifecycle for STAFF/ADMIN, blocks MEMBER, and supports Admin reset', async () => {
    const app = createApp();
    const origin = 'http://localhost:3000';
    const prevIpSource = env.CLIENT_IP_SOURCE;
    env.CLIENT_IP_SOURCE = 'railway';
    const password = 'Password123!';
    const passwordHash = await hashPassword(password);
    const createdIds: string[] = [];

    try {
      const [member, staff, admin] = await Promise.all([
        prisma.user.create({
          data: {
            email: `totp-member-${randomUUID()}@example.com`,
            fullName: 'TOTP Member',
            role: 'MEMBER',
            passwordHash,
            emailVerifiedAt: new Date(),
          },
        }),
        prisma.user.create({
          data: {
            email: `totp-staff-${randomUUID()}@example.com`,
            fullName: 'TOTP Staff',
            role: 'STAFF',
            passwordHash,
            mustChangePassword: false,
          },
        }),
        prisma.user.create({
          data: {
            email: `totp-admin-${randomUUID()}@example.com`,
            fullName: 'TOTP Admin',
            role: 'ADMIN',
            passwordHash,
            mustChangePassword: false,
          },
        }),
      ]);
      createdIds.push(member.id, staff.id, admin.id);

      // Member cannot set up ERP 2FA
      const memberLogin = await request(app)
        .post('/api/v1/auth/login')
        .set('Origin', origin)
        .set('x-real-ip', '198.51.100.11')
        .send({ email: member.email, password });
      expect(memberLogin.status).toBe(200);
      const memberCookie = extractCookie(memberLogin);
      const memberSetup = await request(app)
        .post('/api/v1/auth/totp/setup')
        .set('Origin', origin)
        .set('x-real-ip', '198.51.100.11')
        .set('Cookie', memberCookie)
        .send({});
      expect(memberSetup.status).toBe(403);

      // Staff logs in without 2FA before enabling
      const staffLogin1 = await request(app)
        .post('/api/v1/auth/admin/login')
        .set('Origin', origin)
        .set('x-real-ip', '198.51.100.12')
        .send({ email: staff.email, password });
      expect(staffLogin1.status).toBe(200);
      expect(staffLogin1.body.data.user.totpEnabled).toBe(false);
      expect(staffLogin1.body.data.user.totpSecretEnc).toBeUndefined();
      const staffCookie1 = extractCookie(staffLogin1);

      // Setup TOTP
      const setup = await request(app)
        .post('/api/v1/auth/totp/setup')
        .set('Origin', origin)
        .set('x-real-ip', '198.51.100.12')
        .set('Cookie', staffCookie1)
        .send({});
      expect(setup.status).toBe(200);
      const { secret, otpauthUrl } = setup.body.data as { secret: string; otpauthUrl: string };
      expect(secret).toMatch(/^[A-Z2-7]{32}$/);
      expect(otpauthUrl).toContain('otpauth://totp/');
      expect(otpauthUrl).toContain(`secret=${secret}`);

      // Encrypted at rest in DB
      const staffPending = await prisma.user.findUniqueOrThrow({ where: { id: staff.id } });
      expect(staffPending.totpEnabledAt).toBeNull();
      expect(staffPending.totpSecretEnc).toBeTruthy();
      expect(staffPending.totpSecretEnc).not.toContain(secret);
      expect(decryptTotpSecret(staffPending.totpSecretEnc!)).toBe(secret);

      // Wrong code rejected on confirm
      const badConfirm = await request(app)
        .post('/api/v1/auth/totp/confirm')
        .set('Origin', origin)
        .set('x-real-ip', '198.51.100.12')
        .set('Cookie', staffCookie1)
        .send({ code: '000000' });
      expect(badConfirm.status).toBe(401);
      expect(badConfirm.body.error.code).toBe('AUTH_INVALID_TOTP');

      // Confirm using step - 1 so current step remains unused for login test
      const currentStep = totpStepForTime();
      const prevCode = generateTotpForStep(secret, currentStep - 1);
      const confirm = await request(app)
        .post('/api/v1/auth/totp/confirm')
        .set('Origin', origin)
        .set('x-real-ip', '198.51.100.12')
        .set('Cookie', staffCookie1)
        .send({ code: prevCode });
      expect(confirm.status).toBe(200);
      expect(confirm.body.data.user.totpEnabled).toBe(true);
      expect(confirm.body.data.user.totpSecretEnc).toBeUndefined();

      // Old cookie is revoked because tokenVersion incremented
      const oldSessionCheck = await request(app).get('/api/v1/me').set('Cookie', staffCookie1);
      expect(oldSessionCheck.status).toBe(401);

      // Login with wrong password does NOT reveal TOTP_REQUIRED
      const wrongPassLogin = await request(app)
        .post('/api/v1/auth/admin/login')
        .set('Origin', origin)
        .set('x-real-ip', '198.51.100.13')
        .send({ email: staff.email, password: 'WrongPassword1!' });
      expect(wrongPassLogin.status).toBe(401);
      expect(wrongPassLogin.body.error.code).toBe('AUTH_INVALID_CREDENTIALS');

      // Login with right password but missing TOTP -> TOTP_REQUIRED, no cookie
      const missingTotpLogin = await request(app)
        .post('/api/v1/auth/admin/login')
        .set('Origin', origin)
        .set('x-real-ip', '198.51.100.13')
        .send({ email: staff.email, password });
      expect(missingTotpLogin.status).toBe(401);
      expect(missingTotpLogin.body.error.code).toBe('TOTP_REQUIRED');
      expect(missingTotpLogin.headers['set-cookie']).toBeUndefined();

      // Replay of the exact code already consumed in confirm -> rejected
      const replayLogin = await request(app)
        .post('/api/v1/auth/admin/login')
        .set('Origin', origin)
        .set('x-real-ip', '198.51.100.13')
        .send({ email: staff.email, password, totpCode: prevCode });
      expect(replayLogin.status).toBe(401);
      expect(replayLogin.body.error.code).toBe('AUTH_INVALID_TOTP');

      // Valid current-step code -> login succeeds
      const currentCode = generateTotpForStep(secret, currentStep);
      const totpLogin = await request(app)
        .post('/api/v1/auth/admin/login')
        .set('Origin', origin)
        .set('x-real-ip', '198.51.100.14')
        .send({ email: staff.email, password, totpCode: currentCode });
      expect(totpLogin.status).toBe(200);
      expect(totpLogin.body.data.user.totpEnabled).toBe(true);
      const staffCookie2 = extractCookie(totpLogin);

      // Disable with wrong password -> 401
      const nextCode = generateTotpForStep(secret, currentStep + 1);
      const badDisable = await request(app)
        .post('/api/v1/auth/totp/disable')
        .set('Origin', origin)
        .set('x-real-ip', '198.51.100.14')
        .set('Cookie', staffCookie2)
        .send({ currentPassword: 'WrongPassword1!', code: nextCode });
      expect(badDisable.status).toBe(401);

      // Disable with right password + next-step code -> succeeds
      const goodDisable = await request(app)
        .post('/api/v1/auth/totp/disable')
        .set('Origin', origin)
        .set('x-real-ip', '198.51.100.14')
        .set('Cookie', staffCookie2)
        .send({ currentPassword: password, code: nextCode });
      expect(goodDisable.status).toBe(200);
      expect(goodDisable.body.data.user.totpEnabled).toBe(false);
      const staffCookie3 = extractCookie(goodDisable);

      // Re-enable for Admin reset test
      const setup2 = await request(app)
        .post('/api/v1/auth/totp/setup')
        .set('Origin', origin)
        .set('x-real-ip', '198.51.100.15')
        .set('Cookie', staffCookie3)
        .send({});
      expect(setup2.status).toBe(200);
      const confirm2 = await request(app)
        .post('/api/v1/auth/totp/confirm')
        .set('Origin', origin)
        .set('x-real-ip', '198.51.100.15')
        .set('Cookie', staffCookie3)
        .send({ code: generateTotpForStep(setup2.body.data.secret, totpStepForTime()) });
      expect(confirm2.status).toBe(200);
      const staffCookie4 = extractCookie(confirm2);

      // Admin logs in, cannot self-reset, CAN reset staff 2FA with reason
      const adminLogin = await request(app)
        .post('/api/v1/auth/admin/login')
        .set('Origin', origin)
        .set('x-real-ip', '198.51.100.16')
        .send({ email: admin.email, password });
      expect(adminLogin.status).toBe(200);
      const adminCookie = extractCookie(adminLogin);

      const selfReset = await request(app)
        .post(`/api/v1/admin/staff/${admin.id}/reset-totp`)
        .set('Origin', origin)
        .set('x-real-ip', '198.51.100.16')
        .set('Cookie', adminCookie)
        .send({ reason: 'Self reset attempt' });
      expect(selfReset.status).toBe(400);
      expect(selfReset.body.error.code).toBe('TOTP_SELF_RESET_FORBIDDEN');

      const resetStaff = await request(app)
        .post(`/api/v1/admin/staff/${staff.id}/reset-totp`)
        .set('Origin', origin)
        .set('x-real-ip', '198.51.100.16')
        .set('Cookie', adminCookie)
        .send({ reason: 'Nhân sự mất điện thoại xác thực' });
      expect(resetStaff.status).toBe(200);
      expect(resetStaff.body.data.totpEnabled).toBe(false);

      // Staff session revoked immediately after Admin reset
      const revokedStaff = await request(app).get('/api/v1/me').set('Cookie', staffCookie4);
      expect(revokedStaff.status).toBe(401);

      // Audit logs recorded for enable, disable, and reset
      const audits = await prisma.auditLog.findMany({
        where: {
          entityId: staff.id,
          action: { in: ['TOTP_ENABLE', 'TOTP_DISABLE', 'TOTP_RESET'] },
        },
      });
      const actions = new Set(audits.map((a) => a.action));
      expect(actions.has('TOTP_ENABLE')).toBe(true);
      expect(actions.has('TOTP_DISABLE')).toBe(true);
      expect(actions.has('TOTP_RESET')).toBe(true);
    } finally {
      env.CLIENT_IP_SOURCE = prevIpSource;
      await cleanupAuditLogs({ entityId: { in: createdIds } });
      await prisma.user.deleteMany({ where: { id: { in: createdIds } } });
    }
  }, 60000);

  it('stores SupportConversation.guestSessionToken as SHA-256 hash while preserving raw client token contract', async () => {
    const app = createApp();
    let conversationId: string | undefined;

    try {
      const created = await request(app)
        .post('/api/v1/support/live-chat/session')
        .send({ guestContact: 'guest-chat@example.com' });
      expect(created.status).toBe(201);
      conversationId = created.body.data.conversationId;
      const rawToken = created.body.data.guestSessionToken as string;
      expect(rawToken).toMatch(/^[0-9a-f-]{36}$/i);

      const stored = await prisma.supportConversation.findUniqueOrThrow({
        where: { id: conversationId },
      });
      expect(stored.guestSessionToken).not.toBe(rawToken);
      expect(stored.guestSessionToken).toBe(hashToken(rawToken));
      expect(stored.guestSessionToken).toMatch(/^[a-f0-9]{64}$/);

      // Restoring session with raw UUID works and returns raw UUID (not DB hash)
      const restored = await request(app)
        .post('/api/v1/support/live-chat/session')
        .set('x-guest-chat-token', rawToken)
        .send({ guestContact: 'guest-chat-updated@example.com' });
      expect(restored.status).toBe(201);
      expect(restored.body.data.conversationId).toBe(conversationId);
      expect(restored.body.data.guestSessionToken).toBe(rawToken);

      // Reading messages with raw UUID succeeds
      const msgs = await request(app)
        .get('/api/v1/support/live-chat/messages')
        .set('x-guest-chat-token', rawToken);
      expect(msgs.status).toBe(200);

      // Passing the DB SHA-256 hash directly as header is rejected
      const usingHash = await request(app)
        .get('/api/v1/support/live-chat/messages')
        .set('x-guest-chat-token', stored.guestSessionToken!);
      expect(usingHash.status).toBe(401);
      expect(usingHash.body.error.code).toBe('CHAT_SESSION_INVALID');
    } finally {
      if (conversationId)
        await prisma.supportConversation.deleteMany({ where: { id: conversationId } });
    }
  });

  it('requires Turnstile only for brand-new Guest live-chat sessions, skipping Member and valid Guest resume', async () => {
    const app = createApp();
    const prevSecret = env.TURNSTILE_SECRET_KEY;
    const prevCors = env.CORS_ORIGIN;
    const createdConvIds: string[] = [];
    let memberId: string | undefined;
    const siteverify = vi.fn(
      async () =>
        new Response(
          JSON.stringify({ success: true, action: 'live_chat', hostname: 'localhost' }),
          {
            status: 200,
            headers: { 'Content-Type': 'application/json' },
          },
        ),
    );

    try {
      env.TURNSTILE_SECRET_KEY = 'turnstile-live-chat-test-secret';
      env.CORS_ORIGIN = 'http://localhost:3000';
      vi.stubGlobal('fetch', siteverify);

      // 1. Fresh Guest without Turnstile is rejected (403 TURNSTILE_REQUIRED)
      const blocked = await request(app).post('/api/v1/support/live-chat/session').send({});
      expect(blocked.status).toBe(403);
      expect(blocked.body.error.code).toBe('TURNSTILE_REQUIRED');
      expect(siteverify).toHaveBeenCalledTimes(0);

      // 2. Fresh Guest with valid Turnstile creates session (1 siteverify call)
      const created = await request(app)
        .post('/api/v1/support/live-chat/session')
        .set('x-turnstile-token', 'valid-guest-token')
        .send({});
      expect(created.status).toBe(201);
      expect(siteverify).toHaveBeenCalledTimes(1);
      createdConvIds.push(created.body.data.conversationId);
      const guestToken = created.body.data.guestSessionToken as string;

      // 3. Resuming existing Guest session skips Turnstile completely
      const resumed = await request(app)
        .post('/api/v1/support/live-chat/session')
        .set('x-guest-chat-token', guestToken)
        .send({ guestContact: 'resume-ok@example.com' });
      expect(resumed.status).toBe(201);
      expect(resumed.body.data.conversationId).toBe(created.body.data.conversationId);
      expect(siteverify).toHaveBeenCalledTimes(1);

      // 4. Forged Guest UUID cannot bypass Turnstile or create a session
      const forged = await request(app)
        .post('/api/v1/support/live-chat/session')
        .set('x-guest-chat-token', randomUUID())
        .send({});
      expect(forged.status).toBe(401);
      expect(forged.body.error.code).toBe('CHAT_SESSION_INVALID');

      // 5. Authenticated Member opens/resumes live chat without Turnstile
      const member = await prisma.user.create({
        data: {
          email: `chat-member-${randomUUID().slice(0, 8)}@example.com`,
          canonicalEmail: `chat-member-${randomUUID().slice(0, 8)}@example.com`,
          passwordHash: await hashPassword('MemberPass123!'),
          fullName: 'Chat Member',
          role: 'MEMBER',
          emailVerifiedAt: new Date(),
        },
      });
      memberId = member.id;
      const memberCookie = `accessToken=${signAccessToken(member)}`;
      const memberChat = await request(app)
        .post('/api/v1/support/live-chat/session')
        .set('Origin', 'http://localhost:3000')
        .set('Cookie', memberCookie)
        .send({});
      expect(memberChat.status).toBe(201);
      createdConvIds.push(memberChat.body.data.conversationId);
      expect(siteverify).toHaveBeenCalledTimes(1);
    } finally {
      vi.unstubAllGlobals();
      env.TURNSTILE_SECRET_KEY = prevSecret;
      env.CORS_ORIGIN = prevCors;
      if (createdConvIds.length)
        await prisma.supportConversation.deleteMany({ where: { id: { in: createdConvIds } } });
      if (memberId) await prisma.user.deleteMany({ where: { id: memberId } });
    }
  });

  it('enables PostgreSQL Row-Level Security (default-deny) on every public schema table', async () => {
    const tables = await prisma.$queryRaw<Array<{ tablename: string; rowsecurity: boolean }>>`
      SELECT tablename, rowsecurity
      FROM pg_tables
      WHERE schemaname = 'public'
      ORDER BY tablename
    `;
    expect(tables.length).toBeGreaterThanOrEqual(34);
    const unprotected = tables.filter((t) => !t.rowsecurity).map((t) => t.tablename);
    expect(unprotected).toEqual([]);

    const policies = await prisma.$queryRaw<Array<{ tablename: string; policyname: string }>>`
      SELECT tablename, policyname
      FROM pg_policies
      WHERE schemaname = 'public'
    `;
    expect(policies).toEqual([]);
  });
});
