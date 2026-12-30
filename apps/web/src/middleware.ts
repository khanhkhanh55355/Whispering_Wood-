import { NextResponse, type NextRequest } from 'next/server';
import { contentSecurityPolicy } from '../security.config.mjs';
import {
  getAdminHostname,
  getStoreOrigin,
  isAdminPath,
  isAdminRequestHost,
  normalizeHostname,
  resolveHostRouteAction,
} from './lib/adminHost';
import { isPreviewDeploymentHost, isPrivateNoIndexPath } from './lib/seo';

const NOT_FOUND_REWRITE_PATH = '/__ww_not_found__';

function applySecurityHeaders(
  response: NextResponse,
  policy: string,
  noIndex: boolean,
): NextResponse {
  response.headers.set('Content-Security-Policy', policy);
  response.headers.set('Cache-Control', 'private, no-store');
  if (noIndex) {
    response.headers.set('X-Robots-Tag', 'noindex, nofollow, noarchive');
  }
  return response;
}

export function middleware(request: NextRequest) {
  const nonce = btoa(crypto.randomUUID());
  const policy = contentSecurityPolicy(nonce);
  const headers = new Headers(request.headers);
  headers.set('x-nonce', nonce);
  headers.set('Content-Security-Policy', policy);

  const pathname = request.nextUrl.pathname;
  const adminHostname = getAdminHostname();
  const storeHostname = normalizeHostname(getStoreOrigin());
  const requestHost = request.headers.get('host') ?? request.nextUrl.hostname;
  const onAdminHost = isAdminRequestHost(requestHost, adminHostname);
  const onAdminPath = isAdminPath(pathname);
  const noIndex =
    onAdminHost ||
    onAdminPath ||
    isPrivateNoIndexPath(pathname) ||
    isPreviewDeploymentHost(requestHost);

  const action = resolveHostRouteAction({
    adminHostname,
    storeHostname,
    requestHost,
    pathname,
  });

  if (action === 'redirect_admin' && adminHostname) {
    const forwardedProto = request.headers.get('x-forwarded-proto')?.split(',')[0]?.trim();
    const protocol =
      forwardedProto === 'https' || request.nextUrl.protocol === 'https:' ? 'https:' : 'http:';
    const portMatch = requestHost.match(/:(\d{1,5})$/);
    const authority = portMatch ? `${adminHostname}:${portMatch[1]}` : adminHostname;
    const target = new URL('/admin', `${protocol}//${authority}`);
    return applySecurityHeaders(NextResponse.redirect(target, 307), policy, true);
  }

  if (action === 'not_found') {
    const target = request.nextUrl.clone();
    target.pathname = NOT_FOUND_REWRITE_PATH;
    target.search = '';
    const response = NextResponse.rewrite(target, {
      request: { headers },
      status: 404,
    });
    return applySecurityHeaders(response, policy, noIndex);
  }

  const response = NextResponse.next({ request: { headers } });
  return applySecurityHeaders(response, policy, noIndex);
}
export const config = { matcher: ['/((?!api|_next/static|_next/image|assets|favicon.ico|robots.txt|sitemap.xml).*)'] };
