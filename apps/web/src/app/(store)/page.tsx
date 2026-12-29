import { Suspense } from 'react';
import { HomePage } from '@/features/catalog/HomePage';
import { selectForestPicks } from '@/features/catalog/luxuryHelpers';
import { catalogApi } from '@/lib/api/catalog.api';
import type { Product } from '@/types/catalog.types';

export default async function Page() {
  const ssrOptions = { signal: AbortSignal.timeout(2500), quiet: true } as const;
  const [configRes, preOrderRes, newestRes, collectorRes] = await Promise.allSettled([
    catalogApi.config(ssrOptions),
    catalogApi.products({ locale: 'vi', stockMode: 'PRE_ORDER', sort: 'newest', limit: 3 }, ssrOptions),
    catalogApi.products({ locale: 'vi', sort: 'newest', limit: 6 }, ssrOptions),
    catalogApi.products({ locale: 'vi', collectorHighlight: true, sort: 'collector_order', limit: 4 }, ssrOptions),
  ]);

  const initialConfig = configRes.status === 'fulfilled' ? configRes.value.data : undefined;
  const initialProducts =
    newestRes.status === 'fulfilled'
      ? selectForestPicks(
          preOrderRes.status === 'fulfilled' ? preOrderRes.value.data : ([] as Product[]),
          newestRes.value.data,
          3,
        )
      : undefined;
  const initialCollector = collectorRes.status === 'fulfilled' ? collectorRes.value.data : undefined;

  return (
    <Suspense>
      <HomePage
        initialConfig={initialConfig}
        initialProducts={initialProducts}
        initialCollector={initialCollector}
      />
    </Suspense>
  );
}
