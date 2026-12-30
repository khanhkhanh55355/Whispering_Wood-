import type { Metadata } from 'next';
import { Suspense } from 'react';
import { CertificatesPage } from '@/features/catalog/CertificatesPage';
import { catalogApi } from '@/lib/api/catalog.api';
import { DEFAULT_OG_IMAGE, SITE_NAME } from '@/lib/seo';

const PAGE_TITLE = `Chứng nhận Hợp tác Studio | ${SITE_NAME}`;
const PAGE_DESCRIPTION =
  'Giấy chứng nhận hợp tác và ủy quyền phân phối chính thức từ các Studio Tarot & Oracle đồng hành cùng Whispering Woods.';

export const metadata: Metadata = {
  title: PAGE_TITLE,
  description: PAGE_DESCRIPTION,
  alternates: { canonical: '/chung-nhan' },
  openGraph: {
    type: 'website',
    url: '/chung-nhan',
    title: PAGE_TITLE,
    description: PAGE_DESCRIPTION,
    images: [{ url: DEFAULT_OG_IMAGE, width: 1200, height: 630, alt: PAGE_TITLE }],
  },
};

export default async function Page() {
  const ssrOptions = { signal: AbortSignal.timeout(2500), quiet: true } as const;
  const res = await catalogApi.certificates(undefined, ssrOptions).catch(() => null);
  return (
    <Suspense>
      <CertificatesPage initialCertificates={res?.data} />
    </Suspense>
  );
}
