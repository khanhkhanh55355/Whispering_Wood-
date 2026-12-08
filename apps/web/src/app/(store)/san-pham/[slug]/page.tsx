import { Suspense } from 'react';
import { ProductPage } from '@/features/catalog/CatalogPages';
export default async function Page({ params }: { params: Promise<{ slug: string }> }) { const { slug } = await params; return <Suspense><ProductPage slug={slug} /></Suspense>; }
