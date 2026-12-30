import type { Metadata } from 'next';
import { cache } from 'react';
import { PolicyContent } from '@/features/catalog/PolicyContent';
import { catalogApi } from '@/lib/api/catalog.api';
import { buildPolicyMetadata } from '@/lib/seo';

const loadPolicy = cache(async (slug: string) =>
  catalogApi
    .policy(slug, 'vi', { signal: AbortSignal.timeout(2500), quiet: true })
    .then((result) => result.data)
    .catch(() => undefined),
);

export async function generateMetadata({
  params,
}: {
  params: Promise<{ slug: string }>;
}): Promise<Metadata> {
  const { slug } = await params;
  const policy = await loadPolicy(slug);
  return buildPolicyMetadata(policy, slug);
}

export default async function Page({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const initialPolicy = await loadPolicy(slug);
  return <PolicyContent slug={slug} initialPolicy={initialPolicy} />;
}
