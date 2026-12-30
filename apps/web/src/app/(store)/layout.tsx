import { JsonLd } from '@/components/ui/JsonLd';
import type { ReactNode } from 'react';
import { ForestBackground } from '@/components/store/ForestBackground';
import { StoreShell } from '@/components/store/StoreShell';
import { buildOrganizationJsonLd, buildWebSiteJsonLd } from '@/lib/seo';

const orgJsonLd = buildOrganizationJsonLd();
const webSiteJsonLd = buildWebSiteJsonLd();

export default function StoreLayout({ children }: { children: ReactNode }) {
  return (
    <div className="relative min-h-screen">
      <JsonLd data={orgJsonLd} />
      <JsonLd data={webSiteJsonLd} />
      <ForestBackground fixed />
      <div className="relative z-10">
        <StoreShell>{children}</StoreShell>
      </div>
    </div>
  );
}
