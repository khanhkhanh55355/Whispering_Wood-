import type { Banner, BannerTranslations } from '@/types/catalog.types';
import type { Locale } from '@/types/common.types';

export const BANNER_TRANSLATION_LOCALES = ['en', 'zh', 'ko'] as const;
export type BannerTranslationLocale = (typeof BANNER_TRANSLATION_LOCALES)[number];

export function bannerScheduleState(
  banner: Pick<Banner, 'isActive' | 'startsAt' | 'endsAt'>,
  nowMs = Date.now(),
): 'INACTIVE' | 'SCHEDULED' | 'EXPIRED' | 'ACTIVE' {
  if (!banner.isActive) return 'INACTIVE';
  if (banner.startsAt) {
    const startMs = Date.parse(banner.startsAt);
    if (!Number.isNaN(startMs) && startMs > nowMs) return 'SCHEDULED';
  }
  if (banner.endsAt) {
    const endMs = Date.parse(banner.endsAt);
    if (!Number.isNaN(endMs) && endMs <= nowMs) return 'EXPIRED';
  }
  return 'ACTIVE';
}

export function activeHeroBanners(banners?: readonly Banner[] | null, nowMs = Date.now()): Banner[] {
  if (!banners?.length) return [];
  return banners
    .filter((banner) => bannerScheduleState(banner, nowMs) === 'ACTIVE')
    .slice()
    .sort((a, b) => a.sortOrder - b.sortOrder || a.id.localeCompare(b.id));
}

export function isNewsHeroBanner(banner?: Pick<Banner, 'postSlug' | 'linkUrl'> | null): boolean {
  if (!banner) return false;
  if (banner.postSlug) return true;
  return Boolean(banner.linkUrl && /^\/tin-tuc(?:\/|$)/.test(banner.linkUrl.trim()));
}

export function resolveBannerText(
  banner: Pick<Banner, 'title' | 'description' | 'translations'>,
  locale: Locale,
): { title: string; description: string | null } {
  if (locale === 'vi') {
    return {
      title: banner.title,
      description: banner.description?.trim() ? banner.description : null,
    };
  }
  const translated = banner.translations?.[locale];
  const title = translated?.title?.trim() || banner.title;
  const description = translated?.description?.trim() || (banner.description?.trim() ? banner.description : null);
  return { title, description };
}

export function normalizeBannerTranslations(
  draft: Partial<Record<BannerTranslationLocale, { title?: string; description?: string }>>,
): BannerTranslations | null {
  const result: BannerTranslations = {};
  for (const locale of BANNER_TRANSLATION_LOCALES) {
    const entry = draft[locale];
    if (!entry) continue;
    const title = entry.title?.trim();
    const description = entry.description?.trim();
    if (title || description) {
      result[locale] = {
        ...(title ? { title } : {}),
        ...(description ? { description } : {}),
      };
    }
  }
  return Object.keys(result).length ? result : null;
}

export function safeHeroHref(linkUrl?: string | null): { href: string; external: boolean } | null {
  const value = linkUrl?.trim();
  if (!value) return null;
  if (value.startsWith('/') && !value.startsWith('//')) {
    return { href: value, external: false };
  }
  try {
    const parsed = new URL(value);
    if (parsed.protocol === 'https:') return { href: parsed.href, external: true };
  } catch {
    return null;
  }
  return null;
}
