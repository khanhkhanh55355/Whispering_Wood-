import type { Metadata } from 'next';
import type { ReactNode } from 'react';
import { buildNoIndexMetadata } from '@/lib/seo';

export const metadata: Metadata = buildNoIndexMetadata('Tài khoản thành viên');

export default function AccountLayout({ children }: { children: ReactNode }) {
  return children;
}
