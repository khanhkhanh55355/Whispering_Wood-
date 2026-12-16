import type { ReactNode } from 'react';
import { ForestBackground } from '@/components/store/ForestBackground';
import { StoreShell } from '@/components/store/StoreShell';

const orgJsonLd = {
  '@context': 'https://schema.org',
  '@type': 'Organization',
  name: 'Whispering Woods',
  description: 'Shop bài Tarot, Oracle và Lenormand chính hãng tại Việt Nam.',
  email: 'whisperingwoods291225@gmail.com',
  telephone: '+84917040548',
  sameAs: ['https://www.facebook.com/profile.php?id=61585799369758'],
};

export default function StoreLayout({ children }: { children: ReactNode }) {
  return (
    <div className="relative min-h-screen">
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(orgJsonLd) }} />
      <ForestBackground fixed />
      <div className="relative z-10">
        <StoreShell>{children}</StoreShell>
      </div>
    </div>
  );
}