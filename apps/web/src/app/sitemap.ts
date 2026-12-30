import type { MetadataRoute } from 'next';
import { headers } from 'next/headers';
import { catalogApi } from '@/lib/api/catalog.api';
import { CATEGORY_NAV_ITEMS } from '@/features/catalog/categoryNav';
import { MANDATORY_POLICY_LINKS } from '@/features/catalog/policyLinks';
import {
  getAdminHostname,
  isAdminHostSplitEnabled,
  isAdminRequestHost,
} from '@/lib/adminHost';
import { isPreviewDeploymentHost, resolveSiteUrl } from '@/lib/seo';
import type { Combo, Product, PublicPostSummary } from '@/types/catalog.types';

export const dynamic = 'force-dynamic';

const MAX_PRODUCT_PAGES = 20;
const PRODUCT_PAGE_LIMIT = 100;
const MAX_COMBO_PAGES = 10;
const COMBO_PAGE_LIMIT = 50;
const MAX_POST_PAGES = 10;
const POST_PAGE_LIMIT = 50;

function safeDate(iso: string | null | undefined): Date | undefined {
  if (!iso) return undefined;
  const parsed = new Date(iso);
  return Number.isNaN(parsed.getTime()) ? undefined : parsed;
}

async function fetchAllProducts(): Promise<Product[]> {
  const all: Product[] = [];
  for (let page = 1; page <= MAX_PRODUCT_PAGES; page += 1) {
    try {
      const res = await catalogApi.products(
        { locale: 'vi', page, limit: PRODUCT_PAGE_LIMIT },
        { signal: AbortSignal.timeout(2500), quiet: true },
      );
      all.push(...res.data);
      const total = res.meta?.total ?? res.data.length;
      if (res.data.length < PRODUCT_PAGE_LIMIT || all.length >= total) break;
    } catch {
      break;
    }
  }
  return all;
}

async function fetchAllCombos(): Promise<Combo[]> {
  const all: Combo[] = [];
  for (let page = 1; page <= MAX_COMBO_PAGES; page += 1) {
    try {
      const res = await catalogApi.combos(
        { page, limit: COMBO_PAGE_LIMIT },
        { signal: AbortSignal.timeout(2500), quiet: true },
      );
      all.push(...res.data);
      const total = res.meta?.total ?? res.data.length;
      if (res.data.length < COMBO_PAGE_LIMIT || all.length >= total) break;
    } catch {
      break;
    }
  }
  return all;
}

async function fetchAllPosts(): Promise<PublicPostSummary[]> {
  const all: PublicPostSummary[] = [];
  for (let page = 1; page <= MAX_POST_PAGES; page += 1) {
    try {
      const res = await catalogApi.posts(
        { locale: 'vi', page, limit: POST_PAGE_LIMIT },
        { signal: AbortSignal.timeout(2500), quiet: true },
      );
      all.push(...res.data);
      const total = res.meta?.total ?? res.data.length;
      if (res.data.length < POST_PAGE_LIMIT || all.length >= total) break;
    } catch {
      break;
    }
  }
  return all;
}

export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const reqHeaders = await headers();
  const requestHost = reqHeaders.get('host');
  const adminHostname = getAdminHostname();
  if (
    isAdminHostSplitEnabled(adminHostname) &&
    isAdminRequestHost(requestHost, adminHostname)
  ) {
    return [];
  }

  const base = resolveSiteUrl();
  if (isPreviewDeploymentHost(requestHost, base)) {
    return [];
  }

  const entries: MetadataRoute.Sitemap = [
    { url: `${base}/`, changeFrequency: 'daily', priority: 1.0 },
    { url: `${base}/san-pham`, changeFrequency: 'daily', priority: 0.9 },
    ...CATEGORY_NAV_ITEMS.map((item) => ({
      url: `${base}/san-pham?category=${encodeURIComponent(item.slug)}`,
      changeFrequency: 'daily' as const,
      priority: 0.85,
    })),
    { url: `${base}/combo`, changeFrequency: 'weekly', priority: 0.8 },
    { url: `${base}/tin-tuc`, changeFrequency: 'daily', priority: 0.8 },
    { url: `${base}/chung-nhan`, changeFrequency: 'monthly', priority: 0.75 },
    ...MANDATORY_POLICY_LINKS.map((item) => ({
      url: `${base}/chinh-sach/${item.slug}`,
      changeFrequency: 'monthly' as const,
      priority: 0.5,
    })),
  ];

  const [products, combos, posts] = await Promise.all([
    fetchAllProducts(),
    fetchAllCombos(),
    fetchAllPosts(),
  ]);

  for (const product of products) {
    entries.push({
      url: `${base}/san-pham/${encodeURIComponent(product.slug)}`,
      lastModified: safeDate(product.updatedAt),
      changeFrequency: 'weekly',
      priority: 0.8,
    });
  }

  for (const combo of combos) {
    entries.push({
      url: `${base}/combo/${encodeURIComponent(combo.slug)}`,
      lastModified: safeDate(combo.createdAt),
      changeFrequency: 'weekly',
      priority: 0.7,
    });
  }

  for (const post of posts) {
    entries.push({
      url: `${base}/tin-tuc/${encodeURIComponent(post.slug)}`,
      lastModified: safeDate(post.updatedAt),
      changeFrequency: 'weekly',
      priority: 0.7,
    });
  }

  return entries;
}
