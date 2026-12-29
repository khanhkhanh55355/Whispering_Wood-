import type { MetadataRoute } from "next";
import { headers } from "next/headers";
import {
  getAdminHostname,
  isAdminHostSplitEnabled,
  isAdminRequestHost,
} from "@/lib/adminHost";

export const dynamic = "force-dynamic";

const DEFAULT_SITE_URL = "https://whispering-woods-web.khanhkhanh55355.workers.dev";

function resolveSiteUrl(): string {
  const raw = process.env.NEXT_PUBLIC_SITE_URL?.trim();
  if (!raw) return DEFAULT_SITE_URL;
  try {
    return new URL(raw).origin.replace(/\.workers\.dev\.workers\.dev$/i, '.workers.dev');
  } catch {
    return DEFAULT_SITE_URL;
  }
}

export default async function robots(): Promise<MetadataRoute.Robots> {
  const adminHostname = getAdminHostname();
  const splitEnabled = isAdminHostSplitEnabled(adminHostname);
  if (splitEnabled) {
    const reqHeaders = await headers();
    const requestHost = reqHeaders.get("host");
    if (isAdminRequestHost(requestHost, adminHostname)) {
      return {
        rules: {
          userAgent: "*",
          disallow: "/",
        },
      };
    }
  }

  const base = resolveSiteUrl();
  const disallow = [
    ...(splitEnabled ? [] : ["/admin"]),
    "/tai-khoan",
    "/thanh-toan",
    "/tra-cuu-don",
    "/gio-hang",
  ];
  return {
    rules: {
      userAgent: "*",
      allow: "/",
      disallow,
    },
    sitemap: `${base}/sitemap.xml`,
  };
}
