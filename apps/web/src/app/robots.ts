import type { MetadataRoute } from 'next';
import { headers } from 'next/headers';
import {
  getAdminHostname,
  isAdminHostSplitEnabled,
  isAdminRequestHost,
} from '@/lib/adminHost';
import {
  isPreviewDeploymentHost,
  PRIVATE_NOINDEX_PATHS,
  resolveSiteUrl,
} from '@/lib/seo';

export const dynamic = 'force-dynamic';

export default async function robots(): Promise<MetadataRoute.Robots> {
  const reqHeaders = await headers();
  const requestHost = reqHeaders.get('host');
  const adminHostname = getAdminHostname();
  const splitEnabled = isAdminHostSplitEnabled(adminHostname);
  const base = resolveSiteUrl();

  if (
    (splitEnabled && isAdminRequestHost(requestHost, adminHostname)) ||
    isPreviewDeploymentHost(requestHost, base)
  ) {
    return {
      rules: {
        userAgent: '*',
        disallow: '/',
      },
    };
  }

  const disallow = PRIVATE_NOINDEX_PATHS.filter((path) => !(splitEnabled && path === '/admin'));

  return {
    rules: {
      userAgent: '*',
      allow: '/',
      disallow,
    },
    sitemap: `${base}/sitemap.xml`,
  };
}
