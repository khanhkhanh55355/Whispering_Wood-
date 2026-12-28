export function contentSecurityPolicy(nonce) {
  const api = process.env.API_PROXY_TARGET ? null : process.env.NEXT_PUBLIC_API_URL;
  const apiOrigin = api && /^https?:/.test(api) ? new URL(api).origin : "'self'";
  const development = process.env.NODE_ENV === 'development';
  const directives = [
    "default-src 'self'", "base-uri 'self'", "object-src 'none'", "frame-ancestors 'none'", "form-action 'self'",
    ['script-src', "'self'", nonce ? `'nonce-${nonce}'` : '', development ? "'unsafe-eval'" : '', 'https://challenges.cloudflare.com', 'https://accounts.google.com'].filter(Boolean).join(' '),
    "style-src 'self' 'unsafe-inline' https://accounts.google.com",
    "img-src 'self' data: blob: https://res.cloudinary.com https://qr.sepay.vn https://lh3.googleusercontent.com",
    "font-src 'self'", "media-src 'self' blob: https://res.cloudinary.com",
    ['connect-src', "'self'", apiOrigin !== "'self'" ? apiOrigin : '', 'https://api.cloudinary.com', 'https://challenges.cloudflare.com', 'https://accounts.google.com', development ? 'ws: wss:' : ''].filter(Boolean).join(' '),
    "frame-src https://challenges.cloudflare.com https://accounts.google.com",
  ];
  if (!development) directives.push('upgrade-insecure-requests');
  return directives.join('; ');
}
// Keep Content-Security-Policy exclusively in src/middleware.ts so OpenNext/Cloudflare
// does not emit a second nonce-less CSP header that blocks Next.js inline RSC scripts.
export const securityHeaders = [
  { key: 'X-Frame-Options', value: 'DENY' },
  { key: 'X-Content-Type-Options', value: 'nosniff' },
  { key: 'Referrer-Policy', value: 'strict-origin-when-cross-origin' },
  { key: 'Permissions-Policy', value: 'camera=(), microphone=(), geolocation=(), payment=()' },
  { key: 'Strict-Transport-Security', value: 'max-age=31536000; includeSubDomains' },
  { key: 'Cross-Origin-Opener-Policy', value: 'same-origin-allow-popups' },
  { key: 'Cross-Origin-Resource-Policy', value: 'same-site' },
  { key: 'X-Permitted-Cross-Domain-Policies', value: 'none' },
];
