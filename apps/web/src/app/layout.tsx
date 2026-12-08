import type { Metadata } from 'next';
import { Cormorant_Garamond, Be_Vietnam_Pro, JetBrains_Mono } from 'next/font/google';
import { AppProviders } from '@/features/account/AppProviders';
import { ErrorPopup } from '@/components/ui/ErrorPopup';
import './globals.css';

const sans = Be_Vietnam_Pro({ subsets: ['latin', 'vietnamese'], weight: ['400', '500', '600', '700'], variable: '--font-sans', display: 'swap' });
const display = Cormorant_Garamond({ subsets: ['latin', 'vietnamese'], weight: ['500', '600', '700'], variable: '--font-display', display: 'swap' });
const mono = JetBrains_Mono({ subsets: ['latin', 'vietnamese'], variable: '--font-mono', display: 'swap' });

export const metadata: Metadata = {
  title: 'Whispering Woods — Tarot & Spiritual Sanctuary',
  description: 'Cửa hàng bài Tarot chính hãng tại Việt Nam.',
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html
      lang="vi"
      data-theme="dark"
      className={`${sans.variable} ${display.variable} ${mono.variable}`}
      suppressHydrationWarning
    >
      <body><AppProviders>{children}<ErrorPopup /></AppProviders></body>
    </html>
  );
}
