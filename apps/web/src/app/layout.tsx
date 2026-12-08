import type { Metadata } from 'next';
import { Philosopher } from 'next/font/google';
import { AppProviders } from '@/features/account/AppProviders';
import { ErrorPopup } from '@/components/ui/ErrorPopup';
import './globals.css';

const philosopher = Philosopher({
  subsets: ['latin', 'vietnamese'],
  weight: ['400', '700'],
  variable: '--font-philosopher',
  display: 'swap',
});

export const metadata: Metadata = {
  title: 'Whispering Woods — Tarot & Spiritual Sanctuary',
  description: 'Cửa hàng bài Tarot chính hãng tại Việt Nam.',
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html
      lang="vi"
      data-theme="dark"
      className={philosopher.variable}
      suppressHydrationWarning
    >
      <body><AppProviders>{children}<ErrorPopup /></AppProviders></body>
    </html>
  );
}
