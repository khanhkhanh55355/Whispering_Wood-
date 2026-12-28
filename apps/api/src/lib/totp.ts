import {
  createCipheriv,
  createDecipheriv,
  createHash,
  createHmac,
  randomBytes,
  timingSafeEqual,
} from 'node:crypto';
import { env } from '../config/env';

const BASE32_ALPHABET = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';
const RECOVERY_ALPHABET = '23456789ABCDEFGHJKLMNPQRSTUVWXYZ';
const TOTP_PERIOD_SECONDS = 30;
const TOTP_DIGITS = 6;
const TOTP_WINDOW = 1;

export function base32Encode(buffer: Buffer): string {
  let bits = 0;
  let value = 0;
  let output = '';
  for (const byte of buffer) {
    value = (value << 8) | byte;
    bits += 8;
    while (bits >= 5) {
      output += BASE32_ALPHABET[(value >>> (bits - 5)) & 31];
      bits -= 5;
    }
  }
  if (bits > 0) output += BASE32_ALPHABET[(value << (5 - bits)) & 31];
  return output;
}

export function base32Decode(encoded: string): Buffer {
  const clean = encoded.toUpperCase().replace(/=+$/, '').replace(/\s+/g, '');
  let bits = 0;
  let value = 0;
  const bytes: number[] = [];
  for (const ch of clean) {
    const idx = BASE32_ALPHABET.indexOf(ch);
    if (idx === -1) throw new Error('Invalid base32 character');
    value = (value << 5) | idx;
    bits += 5;
    if (bits >= 8) {
      bytes.push((value >>> (bits - 8)) & 0xff);
      bits -= 8;
    }
  }
  return Buffer.from(bytes);
}

export function generateTotpSecret(): string {
  return base32Encode(randomBytes(20));
}

export function buildTotpUri(email: string, secret: string, issuer = 'Whispering Woods'): string {
  const label = `${encodeURIComponent(issuer)}:${encodeURIComponent(email)}`;
  const params = new URLSearchParams({
    secret,
    issuer,
    algorithm: 'SHA1',
    digits: String(TOTP_DIGITS),
    period: String(TOTP_PERIOD_SECONDS),
  });
  return `otpauth://totp/${label}?${params.toString()}`;
}

export function totpStepForTime(nowMs = Date.now()): number {
  return Math.floor(nowMs / 1000 / TOTP_PERIOD_SECONDS);
}

export function generateTotpForStep(secret: string, step: number): string {
  const key = base32Decode(secret);
  const counter = Buffer.alloc(8);
  counter.writeBigUInt64BE(BigInt(step));
  const hmac = createHmac('sha1', key).update(counter).digest();
  const offset = hmac[hmac.length - 1]! & 0x0f;
  const binary =
    ((hmac[offset]! & 0x7f) << 24) |
    ((hmac[offset + 1]! & 0xff) << 16) |
    ((hmac[offset + 2]! & 0xff) << 8) |
    (hmac[offset + 3]! & 0xff);
  return String(binary % 10 ** TOTP_DIGITS).padStart(TOTP_DIGITS, '0');
}

export function generateTotpCode(secret: string, nowMs = Date.now()): string {
  return generateTotpForStep(secret, totpStepForTime(nowMs));
}

export function verifyTotpCode(
  secret: string,
  code: string,
  options: { nowMs?: number; lastUsedStep?: number | null } = {},
): { valid: true; step: number } | { valid: false; step: null } {
  const normalized = code.trim();
  if (!/^\d{6}$/.test(normalized)) return { valid: false, step: null };
  const currentStep = totpStepForTime(options.nowMs ?? Date.now());
  const provided = Buffer.from(normalized, 'utf8');
  for (let delta = -TOTP_WINDOW; delta <= TOTP_WINDOW; delta++) {
    const candidateStep = currentStep + delta;
    if (candidateStep < 0) continue;
    if (options.lastUsedStep != null && candidateStep <= options.lastUsedStep) continue;
    const expected = Buffer.from(generateTotpForStep(secret, candidateStep), 'utf8');
    if (expected.length === provided.length && timingSafeEqual(expected, provided))
      return { valid: true, step: candidateStep };
  }
  return { valid: false, step: null };
}

function totpKey(): Buffer {
  const material = env.TOTP_ENCRYPTION_KEY;
  if (!material) {
    if (env.NODE_ENV === 'production') {
      throw new Error('TOTP_ENCRYPTION_KEY is required in production.');
    }
    return createHash('sha256')
      .update('whispering:totp-secret:v1:')
      .update(env.JWT_ACCESS_SECRET)
      .digest();
  }
  return createHash('sha256').update('whispering:totp-secret:v1:').update(material).digest();
}

export function generateRecoveryCodes(count = 8): string[] {
  const codes: string[] = [];
  for (let i = 0; i < count; i++) {
    const bytes = randomBytes(8);
    let raw = '';
    for (let j = 0; j < 8; j++) {
      raw += RECOVERY_ALPHABET[bytes[j]! % RECOVERY_ALPHABET.length];
    }
    codes.push(`${raw.slice(0, 4)}-${raw.slice(4)}`);
  }
  return codes;
}

export function normalizeRecoveryCode(code: string): string {
  return code
    .trim()
    .toUpperCase()
    .replace(/[\s-]+/g, '');
}

export function hashRecoveryCode(code: string): string {
  return createHmac('sha256', totpKey())
    .update('whispering:totp-recovery:v1:')
    .update(normalizeRecoveryCode(code))
    .digest('hex');
}

export function verifyAndConsumeRecoveryCode(
  code: string,
  storedHashes: string[],
): { matched: boolean; remainingHashes: string[] } {
  const normalized = normalizeRecoveryCode(code);
  if (!/^[2-9A-HJ-NP-Z]{8}$/.test(normalized) || storedHashes.length === 0) {
    return { matched: false, remainingHashes: storedHashes };
  }
  const candidate = Buffer.from(hashRecoveryCode(normalized), 'utf8');
  let matchedIndex = -1;
  for (let i = 0; i < storedHashes.length; i++) {
    const stored = Buffer.from(storedHashes[i]!, 'utf8');
    if (stored.length === candidate.length && timingSafeEqual(stored, candidate)) {
      matchedIndex = i;
    }
  }
  if (matchedIndex === -1) return { matched: false, remainingHashes: storedHashes };
  return {
    matched: true,
    remainingHashes: storedHashes.filter((_, idx) => idx !== matchedIndex),
  };
}

export function encryptTotpSecret(secret: string): string {
  const iv = randomBytes(12);
  const cipher = createCipheriv('aes-256-gcm', totpKey(), iv);
  const encrypted = Buffer.concat([cipher.update(secret, 'utf8'), cipher.final()]);
  const tag = cipher.getAuthTag();
  return `v1:${iv.toString('hex')}:${tag.toString('hex')}:${encrypted.toString('hex')}`;
}

export function decryptTotpSecret(payload: string): string {
  const parts = payload.split(':');
  if (parts.length !== 4 || parts[0] !== 'v1') throw new Error('Invalid encrypted TOTP payload');
  const [, ivHex, tagHex, cipherHex] = parts;
  const decipher = createDecipheriv('aes-256-gcm', totpKey(), Buffer.from(ivHex!, 'hex'));
  decipher.setAuthTag(Buffer.from(tagHex!, 'hex'));
  const decrypted = Buffer.concat([
    decipher.update(Buffer.from(cipherHex!, 'hex')),
    decipher.final(),
  ]);
  return decrypted.toString('utf8');
}
