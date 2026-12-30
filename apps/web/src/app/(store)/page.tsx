import type { Metadata } from 'next';
import { Suspense } from 'react';
import { HomePage } from '@/features/catalog/HomePage';
import { selectForestPicks } from '@/features/catalog/luxuryHelpers';
import { catalogApi } from '@/lib/api/catalog.api';
import { DEFAULT_DESCRIPTION, DEFAULT_OG_IMAGE, DEFAULT_TITLE } from '@/lib/seo';
import type { Product } from '@/types/catalog.types';

export const metadata: Metadata = {
  title: { absolute: DEFAULT_TITLE },
  description: DEFAULT_DESCRIPTION,
  alternates: { canonical: '/' },
  openGraph: {
    type: 'website',
    url: '/',
    title: DEFAULT_TITLE,
    description: DEFAULT_DESCRIPTION,
    images: [{ url: DEFAULT_OG_IMAGE, width: 1200, height: 630, alt: DEFAULT_TITLE }],
  },
};

export default async function Page() {
  const ssrOptions = { signal: AbortSignal.timeout(2500), quiet: true } as const;
  const [configRes, preOrderRes, newestRes, collectorRes, certificatesRes] =
    await Promise.allSettled([
      catalogApi.config(ssrOptions),
      catalogApi.products({ locale: 'vi', stockMode: 'PRE_ORDER', sort: 'newest', limit: 4 }, ssrOptions),
      catalogApi.products({ locale: 'vi', sort: 'newest', limit: 8 }, ssrOptions),
      catalogApi.products({ locale: 'vi', collectorHighlight: true, sort: 'collector_order', limit: 4 }, ssrOptions),
      catalogApi.certificates(undefined, ssrOptions),
    ]);

  const initialConfig = configRes.status === 'fulfilled' ? configRes.value.data : undefined;
  const initialProducts =
    newestRes.status === 'fulfilled'
      ? selectForestPicks(
          preOrderRes.status === 'fulfilled' ? preOrderRes.value.data : ([] as Product[]),
          newestRes.value.data,
          4,
        )
      : undefined;
  const initialCollector = collectorRes.status === 'fulfilled' ? collectorRes.value.data : undefined;
  const initialCertificates =
    certificatesRes.status === 'fulfilled' ? certificatesRes.value.data : undefined;

  return (
    <Suspense>
      <HomePage
        initialConfig={initialConfig}
        initialProducts={initialProducts}
        initialCollector={initialCollector}
        initialCertificates={initialCertificates}
      />
    </Suspense>
  );
}
