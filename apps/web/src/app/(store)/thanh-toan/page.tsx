import type { Metadata } from 'next';
import { Suspense } from 'react';
import { CheckoutPage } from '@/features/checkout/CheckoutPage';
import { buildNoIndexMetadata } from '@/lib/seo';

export const metadata: Metadata = buildNoIndexMetadata('Thanh toán');

export default function Page() {
  return (
    <Suspense>
      <CheckoutPage />
    </Suspense>
  );
}
