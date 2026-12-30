import type * as C from "@/types/catalog.types";
import type { Locale } from "@/types/common.types";
export type EditorTab = "general" | "variants" | "translations" | "media" | "tags";

export type TranslationDraft = { title: string; shortSummary: string; storyMarkdown: string };

export const LOCALES: Locale[] = ["vi", "en", "zh", "ko"];

export function toMediaInput(items: C.ProductMedia[]): C.MediaInput[] {
  return items.map(({ mediaType, url, publicId, role, variantId }, index) => ({
    mediaType,
    url,
    publicId,
    role,
    sortOrder: index,
    variantId: variantId ?? null,
  }));
}

export function buildTranslationDrafts(
  translations?: C.ProductTranslation[],
): Record<Locale, TranslationDraft> {
  const byLocale = new Map(translations?.map((item) => [item.locale, item]));
  return {
    vi: {
      title: byLocale.get("vi")?.title ?? "",
      shortSummary: byLocale.get("vi")?.shortSummary ?? "",
      storyMarkdown: byLocale.get("vi")?.storyMarkdown ?? "",
    },
    en: {
      title: byLocale.get("en")?.title ?? "",
      shortSummary: byLocale.get("en")?.shortSummary ?? "",
      storyMarkdown: byLocale.get("en")?.storyMarkdown ?? "",
    },
    zh: {
      title: byLocale.get("zh")?.title ?? "",
      shortSummary: byLocale.get("zh")?.shortSummary ?? "",
      storyMarkdown: byLocale.get("zh")?.storyMarkdown ?? "",
    },
    ko: {
      title: byLocale.get("ko")?.title ?? "",
      shortSummary: byLocale.get("ko")?.shortSummary ?? "",
      storyMarkdown: byLocale.get("ko")?.storyMarkdown ?? "",
    },
  };
}

export function getPublishReadiness(
  product?: Pick<C.Product, "variants" | "media"> | null,
) {
  const activeVariants = product?.variants.filter((v) => v.isActive).length ?? 0;
  const mediaCount = product?.media.length ?? 0;
  const hasVariant = activeVariants > 0;
  const hasMedia = mediaCount >= 3 && mediaCount <= 100;
  return {
    activeVariants,
    mediaCount,
    hasVariant,
    hasMedia,
    ready: hasVariant && hasMedia,
  };
}

export const localDateTime = (value?: string | null) =>
    value
      ? new Date(new Date(value).getTime() - new Date(value).getTimezoneOffset() * 60000)
          .toISOString()
          .slice(0, 16)
      : "";
