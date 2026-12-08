import { Suspense } from 'react';
import { OrderPage } from '@/features/account/AccountPages';
export default async function Page({ params }: { params: Promise<{ orderCode: string }> }) { const { orderCode } = await params; return <Suspense><OrderPage code={orderCode} /></Suspense>; }
