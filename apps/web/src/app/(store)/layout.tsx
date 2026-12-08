import type { ReactNode } from 'react';
import { ForestBackground } from '@/components/store/ForestBackground';
import { StoreShell } from '@/components/store/StoreShell';
export default function StoreLayout({ children }: { children: ReactNode }) {
  return <div className="relative min-h-screen"><ForestBackground fixed /><div className="relative z-10"><StoreShell>{children}</StoreShell></div></div>;
}