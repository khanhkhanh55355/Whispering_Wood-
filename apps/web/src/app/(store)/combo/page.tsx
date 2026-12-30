import type { Metadata } from 'next';
import { Suspense } from 'react';
import { ComboPage } from '@/features/catalog/CatalogPages';
import { catalogApi } from '@/lib/api/catalog.api';
import { DEFAULT_OG_IMAGE, SITE_NAME } from '@/lib/seo';

const COMBO_LIST_TITLE = 'Combo bài Tarot, Oracle & Phụ kiện chính hãng';
const COMBO_LIST_DESCRIPTION =
  'Chọn mua combo bài Tarot, Oracle và phụ kiện đồng bộ với mức giá ưu đãi tại Whispering Woods. Minh bạch tồn kho và thời gian dự kiến hàng về.';

export const metadata: Metadata = {
  title: COMBO_LIST_TITLE,
  description: COMBO_LIST_DESCRIPTION,
  alternates: { canonical: '/combo' },
  openGraph: {
    type: 'website',
    url: '/combo',
    title: `${COMBO_LIST_TITLE} | ${SITE_NAME}`,
    description: COMBO_LIST_DESCRIPTION,
    images: [{ url: DEFAULT_OG_IMAGE, width: 1200, height: 630, alt: COMBO_LIST_TITLE }],
  },
  twitter: {
    card: 'summary_large_image',
    title: `${COMBO_LIST_TITLE} | ${SITE_NAME}`,
    description: COMBO_LIST_DESCRIPTION,
    images: [DEFAULT_OG_IMAGE],
  },
};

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
