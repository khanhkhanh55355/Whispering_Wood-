import type { CampaignState, ShopPostStatus, ShopPostType } from '@/types/catalog.types';
import type { Locale } from '@/types/common.types';
import type { MessageKey } from '@/lib/i18n';

export const SHOP_POST_TYPES: readonly ShopPostType[] = [
  'SALE',
  'PRE_ORDER',
  'RESTOCK',
  'NOTICE',
  'NEWS',
];

export const SHOP_POST_STATUSES: readonly ShopPostStatus[] = ['DRAFT', 'PUBLISHED', 'ARCHIVED'];

export function postTypeMessageKey(type: ShopPostType): MessageKey {
  return `newsType${type}` as MessageKey;
}

export function campaignStateMessageKey(state: CampaignState): MessageKey {
  return `newsState${state}` as MessageKey;
}

export function postStatusMessageKey(status: ShopPostStatus): MessageKey {
  return `erpNewsStatus${status}` as MessageKey;
}

export function parseShopPostType(value?: string | null): ShopPostType | undefined {
  if (!value) return undefined;
  const upper = value.trim().toUpperCase();
  return SHOP_POST_TYPES.includes(upper as ShopPostType) ? (upper as ShopPostType) : undefined;
}

export function formatNewsDate(iso: string | null | undefined, locale: Locale): string {
  if (!iso) return '—';
  const parsed = new Date(iso);
  if (Number.isNaN(parsed.getTime())) return '—';
  const bcp47 =
    locale === 'vi' ? 'vi-VN' : locale === 'zh' ? 'zh-CN' : locale === 'ko' ? 'ko-KR' : 'en-US';
  return new Intl.DateTimeFormat(bcp47, {
    timeZone: 'Asia/Ho_Chi_Minh',
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
  }).format(parsed);
}

export function formatNewsDateTime(iso: string | null | undefined, locale: Locale): string {
  if (!iso) return '—';
  const parsed = new Date(iso);
  if (Number.isNaN(parsed.getTime())) return '—';
  const bcp47 =
    locale === 'vi' ? 'vi-VN' : locale === 'zh' ? 'zh-CN' : locale === 'ko' ? 'ko-KR' : 'en-US';
  return new Intl.DateTimeFormat(bcp47, {
    timeZone: 'Asia/Ho_Chi_Minh',
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  }).format(parsed);
}

export function isoToLocalDateTimeInput(iso?: string | null): string {
  if (!iso) return '';
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return '';
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(date.getHours())}:${pad(date.getMinutes())}`;
}

export function localDateTimeInputToIso(value: string): string | null {
  const trimmed = value.trim();
  if (!trimmed) return null;
  const date = new Date(trimmed);
  if (Number.isNaN(date.getTime())) return null;
  return date.toISOString();
}
