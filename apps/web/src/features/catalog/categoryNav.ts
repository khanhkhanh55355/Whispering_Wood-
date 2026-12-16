import type { MessageKey } from '@/lib/i18n';

export const CATEGORY_NAV_ITEMS = [
  { slug: 'tarot', code: 'TAROT', navKey: 'tarot' },
  { slug: 'oracle', code: 'ORACLE', navKey: 'oracle' },
  { slug: 'lenormand', code: 'LENORMAND', navKey: 'lenormand' },
  { slug: 'phu-kien', code: 'ACCESSORY', navKey: 'accessory' },
  { slug: 'khac', code: 'OTHER', navKey: 'other' },
] as const;

export type CategoryNavItem = (typeof CATEGORY_NAV_ITEMS)[number];

export function resolveCategoryItem(value: string | null | undefined): CategoryNavItem | null {
  if (!value) return null;
  const normalized = value.trim().toLowerCase();
  return (
    CATEGORY_NAV_ITEMS.find(
      item => item.slug === normalized || item.code.toLowerCase() === normalized,
    ) ?? null
  );
}

export function resolveCategoryMessageKey(value: string | null | undefined): MessageKey | null {
  const item = resolveCategoryItem(value);
  return item ? item.code : null;
}
