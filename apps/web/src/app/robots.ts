import type { MetadataRoute } from "next";

const DEFAULT_SITE_URL = "https://whispering-woods-web.khanhkhanh55355.workers.dev";

function resolveSiteUrl(): string {
  const raw = process.env.NEXT_PUBLIC_SITE_URL?.trim();
  if (!raw) return DEFAULT_SITE_URL;
  try {
    return new URL(raw).origin;
  } catch {
    return DEFAULT_SITE_URL;
  }
}

export default function robots(): MetadataRoute.Robots {
  const base = resolveSiteUrl();
  return {
    rules: {
      userAgent: "*",
      allow: "/",
      disallow: [
        "/admin",
        "/tai-khoan",
        "/thanh-toan",
        "/tra-cuu-don",
        "/gio-hang",
      ],
    },
    sitemap: `${base}/sitemap.xml`,
  };
}
