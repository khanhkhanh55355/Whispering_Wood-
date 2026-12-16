import '@/styles/erp.css';
import { ErpSidebar } from '@/components/admin/ErpSidebar';

export default function AdminLayout({ children }: { children: React.ReactNode }) {
  return <ErpSidebar>{children}</ErpSidebar>;
}
