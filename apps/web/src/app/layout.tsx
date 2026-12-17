import { headers } from 'next/headers';
import type { Metadata } from 'next';
import localFont from 'next/font/local';
import { AppProviders } from '@/features/account/AppProviders';
import { ErrorPopup } from '@/components/ui/ErrorPopup';
import { ToastViewport } from '@/components/ui/ToastViewport';
import { BoneyardRegistry } from '@/components/ui/BoneyardRegistry';
import './globals.css';
import '@/styles/turnstile.css';
import { TurnstilePrompt } from '@/components/ui/TurnstilePrompt';

const philosopher = localFont({
  src: [
    { path: '../../public/assets/fonts/philosopher-regular.ttf', weight: '400', style: 'normal' },
    { path: '../../public/assets/fonts/philosopher-bold.ttf', weight: '700', style: 'normal' },
  ],
  variable: '--font-philosopher',
  display: 'swap',
});

export const metadata: Metadata = {
  title: 'Whispering Woods — Tarot & Spiritual Sanctuary',
  description: 'Cửa hàng bài Tarot chính hãng tại Việt Nam.',
};

const THEME_INIT_SCRIPT =
  "try{var t=localStorage.getItem('ww-theme');if(t==='light'||t==='dark'){document.documentElement.setAttribute('data-theme',t);}}catch(e){}";

export default async function RootLayout({ children }: { children: React.ReactNode }) {
  const nonce = (await headers()).get('x-nonce') ?? undefined;
  return (
    <html
      lang="vi"
      data-theme="dark"
      className={philosopher.variable}
      suppressHydrationWarning
    >
      <head>
        <link rel="preconnect" href="https://res.cloudinary.com" crossOrigin="anonymous" />
        <link rel="dns-prefetch" href="https://res.cloudinary.com" />
        <script nonce={nonce} dangerouslySetInnerHTML={{ __html: THEME_INIT_SCRIPT }} />
      </head>
      <body><BoneyardRegistry /><AppProviders><TurnstilePrompt />{children}<ErrorPopup /><ToastViewport /></AppProviders></body>
    </html>
  );
}
