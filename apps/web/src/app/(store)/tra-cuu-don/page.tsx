import type { Metadata } from 'next';
import { GuestOrderSupport } from '@/features/support/GuestOrderSupport';
import { buildNoIndexMetadata } from '@/lib/seo';

export const metadata: Metadata = buildNoIndexMetadata('Tra cứu đơn hàng');

export default function Page() {
  return <GuestOrderSupport />;
}
