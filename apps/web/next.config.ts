import { securityHeaders } from './security.config.mjs';
import type { NextConfig } from 'next';
import { PHASE_DEVELOPMENT_SERVER } from 'next/constants';

const nextConfig = (phase: string): NextConfig => {
  const proxyTarget = process.env.API_PROXY_TARGET?.trim();
  let validatedProxyOrigin: string | undefined;
  if (proxyTarget) {
    const url = new URL(proxyTarget);
    if (url.protocol !== 'https:' || url.username || url.password || url.pathname !== '/' || url.search || url.hash) {
      throw new Error('API_PROXY_TARGET must be an HTTPS origin.');
    }
    validatedProxyOrigin = url.origin;
  }
  return {
    distDir: phase === PHASE_DEVELOPMENT_SERVER ? '.next-dev' : '.next',
    devIndicators: false,
    poweredByHeader: false,
    productionBrowserSourceMaps: false,
    env: validatedProxyOrigin ? { SSR_API_PROXY_TARGET: validatedProxyOrigin } : {},
    async headers() { return [{ source: '/:path*', headers: securityHeaders }]; },
    async rewrites() {
      const target = process.env.API_PROXY_TARGET;
      if (!target) return [];
      const url = new URL(target);
      if (url.protocol !== 'https:' || url.username || url.password || url.pathname !== '/' || url.search || url.hash) throw new Error('API_PROXY_TARGET must be an HTTPS origin.');
      return [{ source: '/api/v1/:path*', destination: `${url.origin}/api/v1/:path*` }];
    },
    images: {
      unoptimized: true,
      remotePatterns: [
        {
          protocol: 'https',
          hostname: 'res.cloudinary.com',
        },
      ],
    },
  };
};

export default nextConfig;
