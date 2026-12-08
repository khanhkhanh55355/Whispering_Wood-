import type { Locale, Vnd } from '@/types/common.types';
const intlLocale: Record<Locale, string> = { vi: 'vi-VN', en: 'en-GB', zh: 'zh-CN', ko: 'ko-KR' };
/** Render monetary output inside an element with className="tabular-nums". */
export function formatMoney(value: Vnd, locale: Locale = 'vi') {
  if (!Number.isSafeInteger(value)) throw new RangeError('VNĐ phải là số nguyên an toàn.');
  return `${new Intl.NumberFormat(intlLocale[locale], { maximumFractionDigits: 0 }).format(value)} VNĐ`;
}
export function formatDate(value: string | Date, locale: Locale = 'vi', withTime = false) {
  return new Intl.DateTimeFormat(intlLocale[locale], { timeZone: 'Asia/Ho_Chi_Minh', dateStyle: 'medium', ...(withTime ? { timeStyle: 'short' as const } : {}) }).format(new Date(value));
}
