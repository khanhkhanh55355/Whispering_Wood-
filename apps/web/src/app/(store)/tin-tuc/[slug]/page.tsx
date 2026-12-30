import type { Metadata } from 'next';
import { cache } from 'react';
import { JsonLd } from '@/components/ui/JsonLd';
import { NewsDetailPage } from '@/features/news/NewsDetailPage';
import { catalogApi } from '@/lib/api/catalog.api';
import { buildPostMetadata, buildPostStructuredData } from '@/lib/seo';
import type { PublicPostDetail } from '@/types/catalog.types';

const loadPost = cache(async (slug: string): Promise<PublicPostDetail | undefined> => {
  try {
    const res = await catalogApi.post(slug, 'vi', {
      signal: AbortSignal.timeout(2500),
      quiet: true,
    });
    return res.data;
  } catch {
    return undefined;
  }
});

export async function generateMetadata({
  params,
}: {
  params: Promise<{ slug: string }>;
}): Promise<Metadata> {
  const { slug } = await params;
  const post = await loadPost(slug);
  return buildPostMetadata(post, slug);
}

export default async function Page({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const post = await loadPost(slug);
  const { articleJsonLd, breadcrumbJsonLd } = buildPostStructuredData(post, {
    home: 'Trang chủ',
    news: 'Tin tức',
  });

  return (
    <>
      {articleJsonLd && <JsonLd data={articleJsonLd} />}
      {breadcrumbJsonLd && <JsonLd data={breadcrumbJsonLd} />}
      <NewsDetailPage slug={slug} initialPost={post} />
    </>
  );
}
