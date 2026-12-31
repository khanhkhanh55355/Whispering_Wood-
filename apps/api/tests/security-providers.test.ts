import { describe, it, expect, vi, afterEach } from 'vitest';
import { normalizeSepay } from '../src/integrations/sepay.adapter';
import { verifyTurnstile } from '../src/integrations/turnstile.adapter';
import { resendEmailProvider, sendEmail } from '../src/integrations/resend.adapter';
import * as authService from '../src/services/auth.service';
import { AppError } from '../src/lib/errors';
import { env } from '../src/config/env';
import { prisma } from '../src/lib/prisma';
afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});
const payload = {
  id: 1,
  gateway: 'MBBank',
  accountNumber: '123',
  content: '',
  transferType: 'in' as const,
  transferAmount: 1,
  transactionDate: '2026-02-31 10:00:00',
};
describe('Provider security validation', () => {
  it('rejects impossible calendar timestamps and future bank events', () => {
    expect(() => normalizeSepay(payload)).toThrow();
    expect(() => normalizeSepay({ ...payload, transactionDate: '2099-01-01 00:00:00' })).toThrow();
  });
  it('never lets Prisma diagnostics print query arguments containing PII', async () => {
    const outputs: unknown[][] = [];
    for (const level of ['log', 'error', 'warn'] as const)
      vi.spyOn(console, level).mockImplementation((...args: unknown[]) => {
        outputs.push(args);
      });
    const stdout = vi.spyOn(process.stdout, 'write').mockImplementation((chunk: unknown) => {
      outputs.push([String(chunk)]);
      return true;
    });
    await expect(
      prisma.user.create({
        data: {
          email: 'private-person@example.com',
          fullName: 'Security',
          role: 'INVALID_ROLE' as never,
        },
      }),
    ).rejects.toBeDefined();
    stdout.mockRestore();
    expect(JSON.stringify(outputs)).not.toContain('private-person@example.com');
  });
  it('binds a verified Turnstile token to the intended hostname and action and fails closed on outage', async () => {
    const secret = env.TURNSTILE_SECRET_KEY;
    env.TURNSTILE_SECRET_KEY = 'test-secret';
    const hostname = new URL(env.CORS_ORIGIN.split(',')[0]!).hostname;
    try {
      vi.stubGlobal(
        'fetch',
        vi.fn().mockResolvedValue(
          new Response(JSON.stringify({ success: true, hostname, action: 'register' }), {
            status: 200,
          }),
        ),
      );
      await expect(verifyTurnstile('token', '127.0.0.1', 'register')).resolves.toBeUndefined();
      await expect(verifyTurnstile('token', '127.0.0.1', 'checkout')).rejects.toMatchObject({
        code: 'TURNSTILE_REJECTED',
      });
      vi.stubGlobal(
        'fetch',
        vi
          .fn()
          .mockResolvedValue(
            new Response(
              JSON.stringify({ success: true, hostname: 'attacker.example', action: 'register' }),
              { status: 200 },
            ),
          ),
      );
      await expect(verifyTurnstile('token', '127.0.0.1', 'register')).rejects.toMatchObject({
        code: 'TURNSTILE_REJECTED',
      });
      vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new Error('outage')));
      await expect(verifyTurnstile('token', '127.0.0.1', 'register')).rejects.toMatchObject({
        code: 'TURNSTILE_REJECTED',
      });
    } finally {
      env.TURNSTILE_SECRET_KEY = secret;
    }
  });
  it('logs sanitized Resend rejection details without leaking email addresses and throws 502', async () => {
    const originalKey = env.RESEND_API_KEY;
    env.RESEND_API_KEY = 're_test_key';
    const errorLogs: unknown[][] = [];
    vi.spyOn(console, 'error').mockImplementation((...args: unknown[]) => {
      errorLogs.push(args);
    });
    try {
      vi.stubGlobal(
        'fetch',
        vi.fn().mockResolvedValue(
          new Response(
            JSON.stringify({
              statusCode: 403,
              name: 'validation_error',
              message:
                'You can only send testing emails to your own email address (owner@example.com).',
            }),
            { status: 403, headers: { 'Content-Type': 'application/json' } },
          ),
        ),
      );
      await expect(
        sendEmail('AUTH_VERIFY', 'victim@example.com', { link: 'https://shop.test/verify' }),
      ).rejects.toMatchObject({ statusCode: 502, code: 'EMAIL_DELIVERY_FAILED' });

      const serialized = JSON.stringify(errorLogs);
      expect(serialized).toContain('email_delivery_failed');
      expect(serialized).toContain('validation_error');
      expect(serialized).toContain('[redacted-email]');
      expect(serialized).not.toContain('owner@example.com');
      expect(serialized).not.toContain('victim@example.com');

      vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new Error('socket hang up')));
      await expect(
        sendEmail('AUTH_VERIFY', 'victim@example.com', { link: 'https://shop.test/verify' }),
      ).rejects.toMatchObject({ statusCode: 502, code: 'EMAIL_DELIVERY_FAILED' });
    } finally {
      env.RESEND_API_KEY = originalKey;
    }
  });
  it('rolls back newly created unverified user when registration email delivery fails', async () => {
    const email = `rollback-${Date.now()}@example.com`;
    vi.spyOn(resendEmailProvider, 'send').mockRejectedValueOnce(
      new AppError(502, 'EMAIL_DELIVERY_FAILED', 'Không gửi được email. Vui lòng thử lại.'),
    );
    await expect(
      authService.register({
        email,
        password: 'Password123',
        fullName: 'Rollback Member',
        preferredLocale: 'vi',
      }),
    ).rejects.toMatchObject({ statusCode: 502, code: 'EMAIL_DELIVERY_FAILED' });

    const created = await prisma.user.findUnique({ where: { email } });
    expect(created).toBeNull();
  });
});
