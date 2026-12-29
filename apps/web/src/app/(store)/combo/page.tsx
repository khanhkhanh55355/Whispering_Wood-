import { Suspense } from 'react';
import { ComboPage } from '@/features/catalog/CatalogPages';
import { catalogApi } from '@/lib/api/catalog.api';

export default async function Page({
  searchParams,
}: {
  searchParams: Promise<{ page?: string }>;
}) {
  const sp = await searchParams;
  const page = Number(sp.page) || 1;
  const initialList = await catalogApi
    .combos({ page, limit: 12 }, { signal: AbortSignal.timeout(2500), quiet: true })
    .catch(() => undefined);
  return (
    <Suspense>
      <ComboPage initialList={initialList} initialPage={page} />
    </Suspense>
  );
}
