import vi from '../../messages/vi.json';
import en from '../../messages/en.json';
import zh from '../../messages/zh.json';
import ko from '../../messages/ko.json';
import type { Locale } from '@/types/common.types';
export const locales: Locale[] = ['vi', 'en', 'zh', 'ko'];
export const localeNames: Record<Locale, string> = { vi: 'Tiếng Việt', en: 'English', zh: '中文', ko: '한국어' };
export const localeCodes: Record<Locale, string> = { vi: 'VN', en: 'EN', zh: 'ZH', ko: 'KO' };
export const resolveLocale = (value?: string | null): Locale => locales.includes(value as Locale) ? value as Locale : 'vi';
const dictionaries = { vi, en, zh, ko };
export type MessageKey = keyof typeof vi.ui;
export function translate(locale: Locale, key: MessageKey) { return dictionaries[locale]?.ui[key] || vi.ui[key]; }
export function getDictionary(locale: string = 'vi') { return dictionaries[resolveLocale(locale)]; }
export function localizedContent<T>(content: Partial<Record<Locale, T>>, locale: Locale): T | undefined { return content[locale] ?? content.vi; }

// Only known UI labels are rendered for system values; new codes never leak into the page.
export function valueLabel(locale: Locale, value: string, fallback: MessageKey = 'status') {
  if (locales.includes(value as Locale)) return localeNames[value as Locale];
  if (fallback === 'pointChange' && !Object.hasOwn(dictionaries.vi.ui, value) && !/^[A-Z]+(?:_[A-Z]+)+$/.test(value)) return value;
  return translate(locale, Object.hasOwn(dictionaries.vi.ui, value) ? value as MessageKey : fallback);
}
export function errorText(locale: Locale, error: Error | null | undefined) {
  const code = (error as { code?: string } | null)?.code ?? '';
  if (error && Object.values(dictionaries[locale].ui).includes(error.message)) return error.message;
  const status = (error as { status?: number } | null)?.status;
  let key: MessageKey = 'genericError';
  const specific: Record<string, MessageKey> = {
    REVIEW_ALREADY_EXISTS: 'reviewAlreadyExists', REVIEW_PURCHASE_REQUIRED: 'reviewPurchaseRequired',
    BIRTHDAY_LOCKED: 'birthdayLockedHint', ACCOUNT_HAS_ACTIVE_ORDERS: 'deleteActiveOrders', ACCOUNT_NEGATIVE_POINTS: 'deleteNegativePoints',
    PENDING_ORDER_LIMIT: 'pendingOrderHint', CHECKOUT_COOLDOWN: 'checkoutCooldown', ORDER_QUANTITY_LIMIT: 'orderQuantityLimit',
    INSUFFICIENT_STOCK_FOR_REMATCH: 'rematchUnavailable', INSUFFICIENT_POINTS_FOR_REMATCH: 'rematchUnavailable',
    FILE_TOO_LARGE: 'attachmentHint', TURNSTILE_REQUIRED: 'turnstileTitle', TURNSTILE_REJECTED: 'turnstileTitle', COLLECTOR_REQUIRES_IN_STOCK: 'collectorStockHint', STUDIO_ALREADY_EXISTS: 'studioConflict', INVENTORY_CHANGED_SINCE_DRY_RUN: 'checkSpreadsheetValue',
    TOTP_REQUIRED: 'erpTotpRequired', AUTH_INVALID_TOTP: 'erpTotpInvalid', TOTP_SELF_RESET_FORBIDDEN: 'erpTotpSelfResetError',
    TOTP_SETUP_REQUIRED: 'erpTotpMandatoryNotice', STEP_UP_TOTP_REQUIRED: 'erpStepUpHint',
    TICKET_WINDOW_EXPIRED_24H: 'ticketExpired',
    POST_SLUG_LOCKED: 'newsSlugLocked',
    EMAIL_ALREADY_EXISTS: 'emailAlreadyExists',
    EMAIL_DELIVERY_FAILED: 'emailDeliveryFailed',
    EMAIL_NOT_CONFIGURED: 'emailDeliveryFailed',
  };
  if (specific[code]) return translate(locale, specific[code]);
  if (code === 'NETWORK_ERROR') key = 'networkError';
  else if (code === 'INSUFFICIENT_STOCK') key = 'stockBody';
  else if (['CANCELLED_EXPIRED', 'ORDER_EXPIRED'].includes(code)) key = 'expiredBody';
  else if (code === 'DISCOUNT_LIMIT_NOT_CONFIGURED') key = 'discountUnavailable';
  else if (code === 'VOUCHER_EXCLUDED_SALE_ITEM') key = 'voucherBody';
  else if (code === 'VOUCHER_INVALID_OR_EXPIRED') key = 'voucherInvalid';
  else if (code === 'INSUFFICIENT_POINTS') key = 'pointsInsufficient';
  else if (code === 'ORDER_LOOKUP_NOT_FOUND') key = 'orderLookupNotFound';
  else if (code === 'GUEST_ORDER_NOT_ALLOWED') key = 'guestBody';
  else if (code === 'ADDRESS_LIMIT_REACHED') key = 'addressBody';
  else if (['FILE_LIMIT_EXCEEDED', 'ATTACHMENT_LIMIT_REACHED'].includes(code)) key = 'fileLimit';
  else if (code === 'INVALID_FILE') key = 'fileType';
  else if (/UPLOAD|MEDIA|FILE/.test(code)) key = 'fileUploadError';
  else if (status === 429 || /RATE_LIMIT/.test(code)) key = 'rateLimit';
  else if (code === 'ACCOUNT_PENDING_DELETION') key = 'accountPendingDeletion';
  else if (status === 403) key = 'forbiddenBody';
  else if (status === 401 || /AUTH_INVALID/.test(code)) key = 'authError';
  else if (code === 'VALIDATION_ERROR') key = 'invalidFields';
  return translate(locale, key);
}
