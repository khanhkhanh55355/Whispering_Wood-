import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import { createHash, randomBytes, randomUUID } from 'node:crypto';
import type { User } from '@prisma/client';
import { env } from '../config/env';
import { AppError } from './errors';
let bcryptActive = 0;
const bcryptQueue: Array<() => void> = [];
async function withBcryptSlot<T>(work: () => Promise<T>): Promise<T> {
  if (bcryptActive < 6) bcryptActive++;
  else {
    if (bcryptQueue.length >= 20)
      throw new AppError(503, 'SERVICE_BUSY', 'Hệ thống đang bận, vui lòng thử lại sau vài giây.');
    await new Promise<void>((resolve) => bcryptQueue.push(resolve));
  }
  try {
    return await work();
  } finally {
    const next = bcryptQueue.shift();
    if (next)
      next(); // Transfer this slot directly; new callers cannot steal it.
    else bcryptActive--;
  }
}
export const hashPassword = (password: string) => withBcryptSlot(() => bcrypt.hash(password, 12));
export const verifyPassword = (password: string, hash: string) =>
  withBcryptSlot(() => bcrypt.compare(password, hash));
export const hashToken = (token: string) => createHash('sha256').update(token).digest('hex');
export const newAuthToken = () => randomBytes(32).toString('hex');
export const guestSessionToken = () => randomUUID();
export const signAccessToken = (user: Pick<User, 'id' | 'tokenVersion' | 'role'>) =>
  jwt.sign({ tokenVersion: user.tokenVersion }, env.JWT_ACCESS_SECRET, {
    subject: user.id,
    algorithm: 'HS256',
    expiresIn: (user.role === 'MEMBER'
      ? env.JWT_ACCESS_EXPIRES_IN
      : env.JWT_STAFF_EXPIRES_IN) as jwt.SignOptions['expiresIn'],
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
