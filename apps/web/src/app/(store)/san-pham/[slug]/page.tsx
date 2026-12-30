import type { Metadata } from 'next';
import { cache, Suspense } from 'react';
import { ProductPage } from '@/features/catalog/CatalogPages';
import { catalogApi } from '@/lib/api/catalog.api';
import { buildProductMetadata } from '@/lib/seo';

const loadProduct = cache(async (slug: string) =>
  catalogApi
    .product(slug, 'vi', { signal: AbortSignal.timeout(2500), quiet: true })
    .then((result) => result.data)
    .catch(() => undefined),
);

export async function generateMetadata({
  params,
}: {
  params: Promise<{ slug: string }>;
}): Promise<Metadata> {
  const { slug } = await params;
  const product = await loadProduct(slug);
  return buildProductMetadata(product, slug);
}

export default async function Page({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  // Public Vietnamese content is useful immediately, including before client locale hydration.
  // The client revalidates in the selected locale; checkout always obtains a fresh quote.
  const initialProduct = await loadProduct(slug);
  return (
    <Suspense>
      <ProductPage slug={slug} initialProduct={initialProduct} />
    </Suspense>
  );
}
