import { OAuth2Client } from 'google-auth-library';
import { env } from '../config/env';
import { AppError } from '../lib/errors';
const client = new OAuth2Client();
export async function verifyGoogleIdToken(idToken: string) {
  if (!env.GOOGLE_CLIENT_ID)
    throw new AppError(503, 'GOOGLE_NOT_CONFIGURED', 'Đăng nhập Google chưa được cấu hình.');
  try {
    const ticket = await client.verifyIdToken({ idToken, audience: env.GOOGLE_CLIENT_ID });
    const p = ticket.getPayload();
    if (!p?.sub || !p.email || !p.email_verified) throw new Error('Unverified Google email');
    const email = p.email.toLowerCase();
    return {
      googleId: p.sub,
      email,
      fullName: p.name || email,
      authoritativeEmail:
        email.endsWith('@gmail.com') || email.endsWith('@googlemail.com') || Boolean(p.hd),
    };
  } catch {
    throw new AppError(401, 'AUTH_INVALID_CREDENTIALS', 'Google ID Token không hợp lệ.');
  }
}
