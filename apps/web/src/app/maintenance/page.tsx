import type { Metadata } from 'next';
import { StatusPage } from '@/components/ui/StatusPage';
import { buildNoIndexMetadata } from '@/lib/seo';

export const metadata: Metadata = buildNoIndexMetadata('Đang bảo trì hệ thống');

export default function Page() {
  return <StatusPage status={503} />;
}
