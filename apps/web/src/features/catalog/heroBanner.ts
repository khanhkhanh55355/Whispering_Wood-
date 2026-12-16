import type { Banner, BannerTranslations } from '@/types/catalog.types';
import type { Locale } from '@/types/common.types';

export const BANNER_TRANSLATION_LOCALES = ['en', 'zh', 'ko'] as const;
export type BannerTranslationLocale = (typeof BANNER_TRANSLATION_LOCALES)[number];

export function activeHeroBanners(banners?: readonly Banner[] | null): Banner[] {
  if (!banners?.length) return [];
  return banners
    .filter((banner) => banner.isActive)
    .slice()
    .sort((a, b) => a.sortOrder - b.sortOrder || a.id.localeCompare(b.id));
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
