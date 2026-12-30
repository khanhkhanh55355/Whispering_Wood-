import type { Metadata } from 'next';
import { StatusPage } from '@/components/ui/StatusPage';
import { buildNoIndexMetadata } from '@/lib/seo';

export const metadata: Metadata = buildNoIndexMetadata('Không có quyền truy cập');

export default function Page() {
  return <StatusPage status={403} />;
}
