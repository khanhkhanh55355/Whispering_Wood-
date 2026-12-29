import { PolicyContent } from '@/features/catalog/PolicyContent';
import { catalogApi } from '@/lib/api/catalog.api';

export default async function Page({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const initialPolicy = await catalogApi
    .policy(slug, 'vi', { signal: AbortSignal.timeout(2500), quiet: true })
    .then(result => result.data)
    .catch(() => undefined);
  return <PolicyContent slug={slug} initialPolicy={initialPolicy} />;
}
