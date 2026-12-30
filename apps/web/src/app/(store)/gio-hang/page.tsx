import type { Metadata } from 'next';
import { Suspense } from 'react';
import { CartPage } from '@/features/cart/CartPage';
import { buildNoIndexMetadata } from '@/lib/seo';

export const metadata: Metadata = buildNoIndexMetadata('Giỏ hàng');

export default function Page() {
  return (
    <Suspense>
      <CartPage />
    </Suspense>
  );
}
