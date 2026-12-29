import { Suspense } from 'react';
import { ComboPage } from '@/features/catalog/CatalogPages';
import { catalogApi } from '@/lib/api/catalog.api';

export default async function Page({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const initialCombo = await catalogApi
    .combo(slug, { signal: AbortSignal.timeout(2500), quiet: true })
    .then(result => result.data)
    .catch(() => undefined);
  return (
    <Suspense>
      <ComboPage slug={slug} initialCombo={initialCombo} />
    </Suspense>
  );
}
