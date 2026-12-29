export type HostRouteAction = 'pass' | 'not_found' | 'redirect_admin';

const ADMIN_ALLOWED_SYSTEM_PATHS = new Set(['/forbidden', '/maintenance']);

/**
 * Normalizes a Host header or URL/hostname string to a lowercase bare hostname
 * (strips protocol, path, port, brackets around IPv6, and trailing FQDN dot).
 */
export function normalizeHostname(raw: string | null | undefined): string | null {
  const trimmed = raw?.trim();
  if (!trimmed) return null;
  if (/^https?:\/\//i.test(trimmed)) {
    try {
      return new URL(trimmed).hostname.toLowerCase().replace(/\.$/, '') || null;
    } catch {
      return null;
    }
  }
  const withoutPath = trimmed.split('/')[0]?.trim() ?? '';
  if (!withoutPath) return null;
  // IPv6 host literal: [::1] or [::1]:3000
  if (withoutPath.startsWith('[')) {
    const closing = withoutPath.indexOf(']');
    if (closing <= 1) return null;
    return withoutPath.slice(1, closing).toLowerCase();
  }
  const hostOnly = withoutPath.split(':')[0]?.trim().toLowerCase().replace(/\.$/, '');
  return hostOnly || null;
}

/**
 * Server-only configured Admin subdomain hostname (e.g. "erp.whisperingwoods.vn").
 * Intentionally NOT prefixed with NEXT_PUBLIC_ so the Storefront JS bundle never leaks it.
 */
export function getAdminHostname(): string | null {
  return normalizeHostname(process.env.ADMIN_HOSTNAME);
}

export function getStoreOrigin(): string | null {
  const raw = process.env.NEXT_PUBLIC_SITE_URL?.trim();
  if (!raw) return null;
  try {
    const url = new URL(raw);
    if (url.protocol !== 'http:' && url.protocol !== 'https:') return null;
    return url.origin;
  } catch {
    return null;
  }
}

export function isAdminHostSplitEnabled(adminHostname = getAdminHostname()): boolean {
  if (!adminHostname) return false;
  const storeOrigin = getStoreOrigin();
  const storeHostname = storeOrigin ? normalizeHostname(storeOrigin) : null;
  return storeHostname !== adminHostname;
}

export function isAdminPath(pathname: string): boolean {
  const lower = pathname.toLowerCase();
  return lower === '/admin' || lower.startsWith('/admin/');
}

export function isAdminRequestHost(
  requestHost: string | null | undefined,
  adminHostname = getAdminHostname(),
): boolean {
  if (!adminHostname) return false;
  const normalized = normalizeHostname(requestHost);
  return normalized !== null && normalized === adminHostname;
}

export function resolveHostRouteAction(input: {
  adminHostname: string | null;
  storeHostname?: string | null;
  requestHost: string | null | undefined;
  pathname: string;
}): HostRouteAction {
  const adminHost = normalizeHostname(input.adminHostname);
  if (!adminHost) return 'pass';
  const storeHost = normalizeHostname(input.storeHostname);
  if (storeHost && storeHost === adminHost) return 'pass';

  const onAdminHost = isAdminRequestHost(input.requestHost, adminHost);
  const onAdminPath = isAdminPath(input.pathname);

  if (onAdminHost) {
    if (input.pathname === '/') return 'redirect_admin';
    if (onAdminPath || ADMIN_ALLOWED_SYSTEM_PATHS.has(input.pathname.toLowerCase())) {
      return 'pass';
    }
    return 'not_found';
  }

  // On any non-admin (Storefront) host, /admin* must return 404.
  return onAdminPath ? 'not_found' : 'pass';
}
