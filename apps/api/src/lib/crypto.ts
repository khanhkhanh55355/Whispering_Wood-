import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import { createHash, randomBytes, randomUUID } from 'node:crypto';
import type { User } from '@prisma/client';
import { env } from '../config/env';
export const hashPassword = (password: string) => bcrypt.hash(password, 12);
export const verifyPassword = (password: string, hash: string) => bcrypt.compare(password, hash);
export const hashToken = (token: string) => createHash('sha256').update(token).digest('hex');
export const newAuthToken = () => randomBytes(32).toString('hex');
export const guestSessionToken = () => randomUUID();
export const signAccessToken = (user: Pick<User, 'id' | 'tokenVersion'>) =>
  jwt.sign({ tokenVersion: user.tokenVersion }, env.JWT_ACCESS_SECRET, {
    subject: user.id,
    algorithm: 'HS256',
    expiresIn: env.JWT_ACCESS_EXPIRES_IN as jwt.SignOptions['expiresIn'],
  });
export function verifyAccessToken(token: string) {
  const payload = jwt.verify(token, env.JWT_ACCESS_SECRET, { algorithms: ['HS256'] });
  if (
    typeof payload === 'string' ||
    typeof payload.sub !== 'string' ||
    !Number.isInteger(payload.tokenVersion)
  )
    throw new Error('Invalid JWT claims');
  return { id: payload.sub, tokenVersion: payload.tokenVersion as number };
}
