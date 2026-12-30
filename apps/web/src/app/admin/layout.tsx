import type { Metadata } from 'next';
import '@/styles/erp.css';
import { ErpSidebar } from '@/components/admin/ErpSidebar';
import { buildNoIndexMetadata } from '@/lib/seo';

export const metadata: Metadata = buildNoIndexMetadata('Quản trị hệ thống');

export default function AdminLayout({ children }: { children: React.ReactNode }) {
  return <ErpSidebar>{children}</ErpSidebar>;
}
