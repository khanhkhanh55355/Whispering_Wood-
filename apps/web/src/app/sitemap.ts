import type { MetadataRoute } from 'next';
import { catalogApi } from '@/lib/api/catalog.api';

export const dynamic = 'force-dynamic';

const DEFAULT_SITE_URL = 'https://whispering-woods-web.khanhkhanh55355.workers.dev';

function resolveSiteUrl(): string {
  const raw = process.env.NEXT_PUBLIC_SITE_URL?.trim();
  if (!raw) return DEFAULT_SITE_URL;
  try {
    return new URL(raw).origin;
  } catch {
    return DEFAULT_SITE_URL;
  }
}

export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const base = resolveSiteUrl();
  const now = new Date();
  const entries: MetadataRoute.Sitemap = [
    { url: `${base}/`, lastModified: now, changeFrequency: 'daily', priority: 1.0 },
    { url: `${base}/san-pham`, lastModified: now, changeFrequency: 'daily', priority: 0.9 },
    { url: `${base}/combo`, lastModified: now, changeFrequency: 'weekly', priority: 0.8 },
    { url: `${base}/chinh-sach/purchase-policy`, lastModified: now, changeFrequency: 'monthly', priority: 0.5 },
    { url: `${base}/chinh-sach/return-policy`, lastModified: now, changeFrequency: 'monthly', priority: 0.5 },
    { url: `${base}/chinh-sach/privacy-policy`, lastModified: now, changeFrequency: 'monthly', priority: 0.5 },
  ];

  const ssrOptions = { signal: AbortSignal.timeout(2500), quiet: true } as const;
  const [productsRes, combosRes] = await Promise.allSettled([
    catalogApi.products({ locale: 'vi', limit: 100 }, ssrOptions),
    catalogApi.combos({ page: 1, limit: 50 }, ssrOptions),
  ]);

  if (productsRes.status === 'fulfilled') {
    for (const product of productsRes.value.data) {
      entries.push({
        url: `${base}/san-pham/${encodeURIComponent(product.slug)}`,
        lastModified: now,
        changeFrequency: 'weekly',
        priority: 0.8,
      });
    }
  }

  if (combosRes.status === 'fulfilled') {
    for (const combo of combosRes.value.data) {
      entries.push({
        url: `${base}/combo/${encodeURIComponent(combo.slug)}`,
        lastModified: now,
        changeFrequency: 'weekly',
        priority: 0.7,
      });
    }
  }

  return entries;
}
