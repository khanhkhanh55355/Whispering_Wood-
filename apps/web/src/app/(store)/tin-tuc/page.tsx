import { Suspense } from 'react';
import { NewsListPage } from '@/features/news/NewsListPage';
import { parseShopPostType } from '@/features/news/newsHelpers';
import { catalogApi } from '@/lib/api/catalog.api';
import { buildNewsListMetadata } from '@/lib/seo';

export const metadata = buildNewsListMetadata();

export default async function Page({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const sp = await searchParams;
  const rawType = Array.isArray(sp.type) ? sp.type[0] : sp.type;
  const rawPage = Array.isArray(sp.page) ? sp.page[0] : sp.page;
  const type = parseShopPostType(rawType);
  const parsedPage = Number(rawPage ?? 1);
  const page = Number.isInteger(parsedPage) && parsedPage >= 1 ? parsedPage : 1;

  let initialPosts;
  let initialTotal;
  try {
    const res = await catalogApi.posts(
      { locale: 'vi', type, page, limit: 12 },
      { signal: AbortSignal.timeout(2500), quiet: true },
    );
    initialPosts = res.data;
    initialTotal = res.meta?.total ?? res.data.length;
  } catch {
    // Fallback cleanly to client fetch
  }

  return (
    <Suspense>
      <NewsListPage
        initialPosts={initialPosts}
        initialTotal={initialTotal}
        initialType={type}
        initialPage={page}
      />
    </Suspense>
  );
}
