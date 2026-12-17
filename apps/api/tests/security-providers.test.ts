import { describe, it, expect, vi, afterEach } from 'vitest';
import { normalizeSepay } from '../src/integrations/sepay.adapter';
import { verifyTurnstile } from '../src/integrations/turnstile.adapter';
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
});
