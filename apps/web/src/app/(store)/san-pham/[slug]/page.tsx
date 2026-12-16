import { Suspense } from 'react';
import { ProductPage } from '@/features/catalog/CatalogPages';
import { catalogApi } from '@/lib/api/catalog.api';

export default async function Page({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  // Public Vietnamese content is useful immediately, including before client locale hydration.
  // The client revalidates in the selected locale; checkout always obtains a fresh quote.
  const initialProduct = await catalogApi.product(slug, 'vi', { signal: AbortSignal.timeout(2000), quiet: true })
    .then(result => result.data).catch(() => undefined);
  return <Suspense><ProductPage slug={slug} initialProduct={initialProduct} /></Suspense>;
}
