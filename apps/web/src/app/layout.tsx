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

import {
  DEFAULT_DESCRIPTION,
  DEFAULT_OG_IMAGE,
  DEFAULT_TITLE,
  SITE_NAME,
  resolveSiteUrl,
} from '@/lib/seo';

const SITE_URL = resolveSiteUrl();

export const metadata: Metadata = {
  metadataBase: new URL(SITE_URL),
  title: {
    default: DEFAULT_TITLE,
    template: `%s | ${SITE_NAME}`,
  },
  description: DEFAULT_DESCRIPTION,
  formatDetection: {
    telephone: false,
    date: false,
    address: false,
    email: false,
  },
  openGraph: {
    type: 'website',
    locale: 'vi_VN',
    siteName: SITE_NAME,
    title: DEFAULT_TITLE,
    description: DEFAULT_DESCRIPTION,
    images: [{ url: DEFAULT_OG_IMAGE, width: 1200, height: 630, alt: DEFAULT_TITLE }],
  },
  twitter: {
    card: 'summary_large_image',
    title: DEFAULT_TITLE,
    description: DEFAULT_DESCRIPTION,
    images: [DEFAULT_OG_IMAGE],
  },
};

const THEME_INIT_SCRIPT =
  "try{var t=localStorage.getItem('ww-theme');if(t==='light'||t==='dark'){document.documentElement.setAttribute('data-theme',t);}}catch(e){}";

export default async function RootLayout({ children }: { children: React.ReactNode }) {
  const nonce = (await headers()).get('x-nonce') ?? undefined;
  const turnstileSiteKey =
    process.env.TURNSTILE_SITE_KEY?.trim() ||
    process.env.NEXT_PUBLIC_TURNSTILE_SITE_KEY?.trim() ||
    undefined;
  const googleClientId =
    process.env.GOOGLE_CLIENT_ID?.trim() ||
    process.env.NEXT_PUBLIC_GOOGLE_CLIENT_ID?.trim() ||
    undefined;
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
        {turnstileSiteKey && (
          <>
            <link rel="preconnect" href="https://challenges.cloudflare.com" crossOrigin="anonymous" />
            <link rel="dns-prefetch" href="https://challenges.cloudflare.com" />
          </>
        )}
        <script nonce={nonce} dangerouslySetInnerHTML={{ __html: THEME_INIT_SCRIPT }} />
      </head>
      <body><BoneyardRegistry /><AppProviders googleClientId={googleClientId}><TurnstilePrompt siteKey={turnstileSiteKey} />{children}<ErrorPopup /><ToastViewport /></AppProviders></body>
    </html>
  );
}
