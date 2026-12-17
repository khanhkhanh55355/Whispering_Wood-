import jwt from 'jsonwebtoken';
import { env } from '../config/env';
export const cookieOptions = {
  httpOnly: true,
  secure: env.NODE_ENV === 'production',
  sameSite: 'lax' as const,
  path: '/',
  ...(env.COOKIE_DOMAIN ? { domain: env.COOKIE_DOMAIN } : {}),
};
export function sessionCookieOptions(token: string) {
  const claims = jwt.decode(token) as { exp: number; iat: number };
  return { ...cookieOptions, maxAge: (claims.exp - claims.iat) * 1000 };
}
