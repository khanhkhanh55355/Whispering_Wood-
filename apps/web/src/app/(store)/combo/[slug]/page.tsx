import type { Metadata } from 'next';
import { cache, Suspense } from 'react';
import { ComboPage } from '@/features/catalog/CatalogPages';
import { catalogApi } from '@/lib/api/catalog.api';
import { buildComboMetadata } from '@/lib/seo';

const loadCombo = cache(async (slug: string) =>
  catalogApi
    .combo(slug, { signal: AbortSignal.timeout(2500), quiet: true })
    .then((result) => result.data)
    .catch(() => undefined),
);

export async function generateMetadata({
  params,
}: {
  params: Promise<{ slug: string }>;
}): Promise<Metadata> {
  const { slug } = await params;
  const combo = await loadCombo(slug);
  return buildComboMetadata(combo, slug);
}

export default async function Page({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const initialCombo = await loadCombo(slug);
  return (
    <Suspense>
      <ComboPage slug={slug} initialCombo={initialCombo} />
    </Suspense>
  );
}
