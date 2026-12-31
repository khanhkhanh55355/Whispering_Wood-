import type { Metadata } from 'next';
import { Suspense } from 'react';
import { CatalogPage } from '@/features/catalog/CatalogPages';
import { CATALOG_LIMITS, CATALOG_SORTS } from '@/features/catalog/catalogQuery';
import { catalogApi } from '@/lib/api/catalog.api';
import { buildCatalogMetadata } from '@/lib/seo';
import type { CatalogFilters } from '@/types/catalog.types';

type RawSearchParams = Record<string, string | string[] | undefined>;

function buildCatalogRequest(sp: RawSearchParams): { filters: CatalogFilters; searchString: string } {
  const urlParams = new URLSearchParams();
  for (const [key, value] of Object.entries(sp)) {
    if (Array.isArray(value)) {
      for (const entry of value) {
        if (entry !== undefined) urlParams.append(key, entry);
      }
    } else if (value !== undefined) {
      urlParams.set(key, value);
    }
  }

  const rawLimit = Number(urlParams.get('limit'));
  const limit = CATALOG_LIMITS.includes(rawLimit as (typeof CATALOG_LIMITS)[number]) ? rawLimit : 12;
  const rawSort = urlParams.get('sort') ?? 'newest';
  const sort: (typeof CATALOG_SORTS)[number] = CATALOG_SORTS.includes(
    rawSort as (typeof CATALOG_SORTS)[number],
  )
    ? (rawSort as (typeof CATALOG_SORTS)[number])
    : 'newest';

  const query: Record<string, unknown> = Object.fromEntries(urlParams);
  for (const field of ['minPrice', 'maxPrice', 'page', 'limit']) {
    if (query[field]) query[field] = Number(query[field]);
  }
  for (const flag of ['isOwnBrand', 'onSale', 'hasEdgeFinish']) {
    if (query[flag] !== undefined) query[flag] = query[flag] === 'true';
  }
  if (urlParams.has('tags')) {
    query.tags = urlParams
      .getAll('tags')
      .flatMap((value) => value.split(','))
      .filter(Boolean);
  }
  if (urlParams.has('slugs')) {
    query.slugs = urlParams
      .getAll('slugs')
      .flatMap((value) => value.split(','))
      .map((value) => value.trim())
      .filter(Boolean);
  }

  return {
    filters: { ...(query as CatalogFilters), locale: 'vi', limit, sort },
    searchString: urlParams.toString(),
  };
}

export async function generateMetadata({
  searchParams,
}: {
  searchParams: Promise<RawSearchParams>;
}): Promise<Metadata> {
  return buildCatalogMetadata(await searchParams);
}

export default async function Page({
  searchParams,
}: {
  searchParams: Promise<RawSearchParams>;
}) {
  const { filters, searchString } = buildCatalogRequest(await searchParams);
  const initialData = await catalogApi
    .products(filters, { signal: AbortSignal.timeout(2500), quiet: true })
    .catch(() => undefined);

  return (
    <Suspense>
      <CatalogPage initialData={initialData} initialSearch={searchString} />
    </Suspense>
  );
}
