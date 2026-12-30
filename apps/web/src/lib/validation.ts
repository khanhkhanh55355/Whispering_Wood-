import { AppError } from '@/lib/api/client';

export const MAX_INT = 2147483647;
export const MIN_BIRTHDAY = '1900-01-01';
export const PHONE_PATTERN = '0[35789][0-9]{8}';
export const SLUG_PATTERN = '[a-z0-9]+(?:-[a-z0-9]+)*';
export const VOUCHER_CODE_PATTERN = '[A-Za-z0-9_\\-]+';
export const HTTPS_URL_PATTERN = 'https://.+';
export const CLOUDINARY_URL_PATTERN = 'https://res\\.cloudinary\\.com/.+';

const PHONE_REGEX = /^0[35789][0-9]{8}$/;
const HOTLINE_DIGITS_REGEX = /^(?:0[35789][0-9]{8}|1[89]00[0-9]{4,6})$/;
const SLUG_REGEX = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
const VOUCHER_CODE_REGEX = /^[A-Za-z0-9_-]{1,64}$/;
const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const ISO_DATE_REGEX = /^\d{4}-\d{2}-\d{2}$/;
const HCM_PROVINCES = new Set(['hcm', 'tphcm', 'hochiminh', 'tphochiminh', 'thanhphohochiminh']);

export function todayVn(): string {
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Ho_Chi_Minh' }).format(new Date());
}

export function failValidation(message: string): never {
  throw new AppError('VALIDATION_ERROR', message);
}

export function requireTrimmed(value: FormDataEntryValue | string | null | undefined, message: string, maxLength?: number): string {
  const trimmed = String(value ?? '').trim();
  if (!trimmed) failValidation(message);
  if (maxLength !== undefined && trimmed.length > maxLength) failValidation(message);
  return trimmed;
}

export function optionalTrimmed(value: FormDataEntryValue | string | null | undefined): string | null {
  const trimmed = String(value ?? '').trim();
  return trimmed || null;
}

export function isValidPhone(value: string): boolean {
  return PHONE_REGEX.test(value.trim());
}

export function isValidEmail(value: string): boolean {
  const trimmed = value.trim();
  return trimmed.length <= 254 && EMAIL_REGEX.test(trimmed);
}

export function isValidHotline(value: string): boolean {
  const trimmed = value.trim();
  if (!trimmed || trimmed.length > 30) return false;
  return HOTLINE_DIGITS_REGEX.test(trimmed.replace(/[\s.-]/g, ''));
}

export function isValidSlug(value: string): boolean {
  const trimmed = value.trim();
  return trimmed.length > 0 && trimmed.length <= 200 && SLUG_REGEX.test(trimmed);
}

export function toSlug(value: string): string {
  return value
    .replace(/[đĐ]/g, 'd')
    .normalize('NFD')
    .replace(/\p{Diacritic}/gu, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 200)
    .replace(/-+$/, '');
}

export function toSku(
  productBase: string,
  primaryVariant: string,
  fallbackVariant = '',
  existingSkus: string[] = [],
): string {
  const variantPart = (toSlug(primaryVariant) || toSlug(fallbackVariant)).toUpperCase();
  if (!variantPart) return '';
  const productPart = toSlug(productBase).toUpperCase();
  const base = (productPart ? `${productPart}-${variantPart}` : variantPart)
    .slice(0, 255)
    .replace(/-+$/, '');
  const taken = new Set(existingSkus.map((item) => item.trim().toUpperCase()));
  if (!taken.has(base)) return base;
  for (let suffix = 2; ; suffix++) {
    const tail = `-${suffix}`;
    const candidate = `${base.slice(0, 255 - tail.length).replace(/-+$/, '')}${tail}`;
    if (!taken.has(candidate)) return candidate;
  }
}

export function isValidVoucherCode(value: string): boolean {
  return VOUCHER_CODE_REGEX.test(value.trim());
}

export function isValidHttpsUrl(value: string): boolean {
  const trimmed = value.trim();
  if (!trimmed || trimmed.length > 2000) return false;
  try {
    return new URL(trimmed).protocol === 'https:';
  } catch {
    return false;
  }
}

export function isValidCloudinaryUrl(value: string): boolean {
  const trimmed = value.trim();
  if (!trimmed || trimmed.length > 2000) return false;
  try {
    const parsed = new URL(trimmed);
    return parsed.protocol === 'https:' && parsed.hostname === 'res.cloudinary.com';
  } catch {
    return false;
  }
}

export function isValidLinkUrl(value: string): boolean {
  const trimmed = value.trim();
  if (!trimmed || trimmed.length > 2000) return false;
  if (trimmed.startsWith('/') && !trimmed.startsWith('//')) return true;
  return isValidHttpsUrl(trimmed);
}

export function isValidIsoDate(value: string): boolean {
  if (!ISO_DATE_REGEX.test(value)) return false;
  const [y, m, d] = value.split('-').map(Number);
  const date = new Date(Date.UTC(y, m - 1, d));
  return date.getUTCFullYear() === y && date.getUTCMonth() === m - 1 && date.getUTCDate() === d;
}

export function isValidMonthDay(month: number, day: number): boolean {
  if (!Number.isInteger(month) || !Number.isInteger(day) || month < 1 || month > 12 || day < 1 || day > 31) return false;
  return new Date(Date.UTC(2000, month - 1, day)).getUTCMonth() === month - 1;
}

export function isHcmProvince(province: string): boolean {
  const normalized = province.normalize('NFD').replace(/\p{Diacritic}/gu, '').toLowerCase().replace(/[^a-z]/g, '');
  return HCM_PROVINCES.has(normalized);
}
