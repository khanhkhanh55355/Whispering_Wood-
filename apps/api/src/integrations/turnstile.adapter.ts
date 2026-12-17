import { env } from '../config/env';
import { AppError } from '../lib/errors';

export async function verifyTurnstile(token: string | undefined, ip: string, action: string) {
  if (!env.TURNSTILE_SECRET_KEY && env.NODE_ENV !== 'production') return;
  if (!token || token.length > 2048)
    throw new AppError(403, 'TURNSTILE_REQUIRED', 'Vui lòng hoàn tất xác minh.');
  try {
    const response = await fetch('https://challenges.cloudflare.com/turnstile/v0/siteverify', {
      method: 'POST',
      body: new URLSearchParams({
        secret: env.TURNSTILE_SECRET_KEY!,
        response: token,
        remoteip: ip,
      }),
      signal: AbortSignal.timeout(10000),
    });
    const result = (await response.json()) as {
      success?: boolean;
      hostname?: string;
      action?: string;
    };
    const hosts = env.CORS_ORIGIN.split(',').map((origin) => new URL(origin.trim()).hostname);
    if (
      !response.ok ||
      result.success !== true ||
      result.action !== action ||
      !hosts.includes(result.hostname ?? '')
    )
      throw new Error('rejected');
  } catch {
    throw new AppError(403, 'TURNSTILE_REJECTED', 'Xác minh chưa thành công. Vui lòng thử lại.');
  }
}
