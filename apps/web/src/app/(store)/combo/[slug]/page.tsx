import { Suspense } from 'react';
import { ComboPage } from '@/features/catalog/CatalogPages';
export default async function Page({ params }: { params: Promise<{ slug: string }> }) { const { slug } = await params; return <Suspense><ComboPage slug={slug} /></Suspense>; }
