import type { Metadata } from 'next';
import { normalizeHostname } from '@/lib/adminHost';
import { resolveCategoryItem } from '@/features/catalog/categoryNav';
import { resolveCoverMedia } from '@/features/catalog/luxuryHelpers';
import type { Combo, ProductDetail, PublicPolicy, PublicPostDetail } from '@/types/catalog.types';

export const DEFAULT_SITE_URL = 'https://whispering-woods-web.khanhkhanh55355.workers.dev';
export const SITE_NAME = 'Whispering Woods';
export const DEFAULT_TITLE = 'Whispering Woods — Authentic Tarot & Oracle';
export const DEFAULT_DESCRIPTION =
  'Cửa hàng bài Tarot, Oracle & Lenormand chính hãng tại Việt Nam. Minh bạch chất giấy, mạ cạnh và thời gian dự kiến hàng về.';
export const DEFAULT_OG_IMAGE = '/assets/branding/og-default.png';
export const SITE_LOGO_PATH = '/assets/branding/logo-deer-dark.webp';

export const PRIVATE_NOINDEX_PATHS = [
  '/admin',
  '/tai-khoan',
  '/thanh-toan',
  '/tra-cuu-don',
  '/gio-hang',
  '/dang-nhap',
  '/dang-ky',
  '/quen-mat-khau',
  '/forbidden',
  '/maintenance',
] as const;

export const NOINDEX_ROBOTS: NonNullable<Metadata['robots']> = {
  index: false,
  follow: false,
  nocache: true,
  googleBot: {
    index: false,
    follow: false,
    noimageindex: true,
  },
};

export const NOINDEX_FOLLOW_ROBOTS: NonNullable<Metadata['robots']> = {
  index: false,
  follow: true,
};

export function resolveSiteUrl(raw = process.env.NEXT_PUBLIC_SITE_URL): string {
  const trimmed = raw?.trim();
  if (!trimmed) return DEFAULT_SITE_URL;
  try {
    const url = new URL(trimmed);
    if (url.protocol !== 'http:' && url.protocol !== 'https:') return DEFAULT_SITE_URL;
    return url.origin.replace(/\.workers\.dev\.workers\.dev$/i, '.workers.dev');
  } catch {
    return DEFAULT_SITE_URL;
  }
}

export function toAbsoluteUrl(pathOrUrl: string, baseUrl = resolveSiteUrl()): string {
  const trimmed = pathOrUrl.trim();
  if (!trimmed) return baseUrl;
  if (/^https?:\/\//i.test(trimmed)) return trimmed;
  const normalizedBase = baseUrl.replace(/\/+$/, '');
  const normalizedPath = trimmed.startsWith('/') ? trimmed : `/${trimmed}`;
  return `${normalizedBase}${normalizedPath}`;
}

export function isPrivateNoIndexPath(pathname: string): boolean {
  const lower = pathname.toLowerCase();
  return PRIVATE_NOINDEX_PATHS.some((prefix) => lower === prefix || lower.startsWith(`${prefix}/`));
}

/**
 * Prevents search engines from indexing preview *.workers.dev URLs once a custom
 * canonical production domain is configured via NEXT_PUBLIC_SITE_URL.
 */
export function isPreviewDeploymentHost(
  requestHost: string | null | undefined,
  siteUrl = resolveSiteUrl(),
): boolean {
  const reqHost = normalizeHostname(requestHost);
  if (!reqHost || !reqHost.endsWith('.workers.dev')) return false;
  const canonicalHost = normalizeHostname(siteUrl);
  if (!canonicalHost || canonicalHost.endsWith('.workers.dev')) return false;
  if (canonicalHost === 'localhost' || canonicalHost === '127.0.0.1') return false;
  return reqHost !== canonicalHost;
}

export function stripMarkdown(input: string | null | undefined): string {
  if (!input) return '';
  return input
    .replace(/!\[[^\]]*\]\([^)]*\)/g, ' ')
    .replace(/\[([^\]]+)\]\([^)]*\)/g, '$1')
    .replace(/```[\s\S]*?```/g, ' ')
    .replace(/`([^`]+)`/g, '$1')
    .replace(/^#{1,6}\s+/gm, '')
    .replace(/[*_~>-]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

export function truncateMetaDescription(
  input: string | null | undefined,
  maxLength = 160,
  fallback = DEFAULT_DESCRIPTION,
): string {
  const clean = stripMarkdown(input);
  if (!clean) return fallback;
  if (clean.length <= maxLength) return clean;
  const slice = clean.slice(0, Math.max(0, maxLength - 1));
  const lastSpace = slice.lastIndexOf(' ');
  const trimmed = lastSpace > maxLength * 0.6 ? slice.slice(0, lastSpace) : slice;
  return `${trimmed.replace(/[,.;:!?-]+$/, '').trim()}…`;
}

export function buildNoIndexMetadata(title: string, description = DEFAULT_DESCRIPTION): Metadata {
  return {
    title,
    description,
    robots: NOINDEX_ROBOTS,
  };
}

export interface CategorySeoInfo {
  title: string;
  description: string;
}

const CATEGORY_SEO_MAP: Record<string, CategorySeoInfo> = {
  tarot: {
    title: 'Bài Tarot chính hãng',
    description:
      'Khám phá bộ sưu tập bài Tarot chính hãng tại Whispering Woods — chuẩn Rider-Waite, Thoth, Marseille với thông số chất giấy, mạ cạnh và guidebook minh bạch.',
  },
  oracle: {
    title: 'Bài Oracle chính hãng',
    description:
      'Bộ sưu tập bài Oracle chính hãng đa chủ đề chữa lành, thiên nhiên và trực giác tại Whispering Woods. Thông số in ấn minh bạch, đóng gói cẩn trọng.',
  },
  lenormand: {
    title: 'Bài Lenormand chính hãng',
    description:
      'Các bộ bài Lenormand chính hãng tuyển chọn tại Whispering Woods — nhỏ gọn, sắc nét, phù hợp từ người mới đến nhà sưu tầm.',
  },
  'phu-kien': {
    title: 'Phụ kiện Tarot — Khăn trải, túi đựng & phụ kiện',
    description:
      'Khăn trải bài, túi nhung đựng bài và phụ kiện Tarot tuyển chọn tại Whispering Woods giúp bảo quản bộ bài bền đẹp theo thời gian.',
  },
  khac: {
    title: 'Ấn phẩm & Sản phẩm khác',
    description:
      'Sách hướng dẫn, bộ sưu tập đặc biệt và ấn phẩm Tarot chính hãng tuyển chọn tại Whispering Woods.',
  },
};

const FACET_FILTER_KEYS = [
  'q',
  'sort',
  'minPrice',
  'maxPrice',
  'onSale',
  'hasEdgeFinish',
  'stockMode',
  'level',
  'system',
  'originCountry',
  'isOwnBrand',
  'tags',
  'slugs',
  'publisher',
  'author',
  'illustrator',
  'limit',
] as const;

export function buildCatalogMetadata(
  searchParams: Record<string, string | string[] | undefined>,
): Metadata {
  const first = (key: string): string | undefined => {
    const val = searchParams[key];
    return Array.isArray(val) ? val[0]?.trim() : val?.trim();
  };

  const rawCategory = first('category');
  const categoryItem = resolveCategoryItem(rawCategory);
  const rawStudio = first('studio');
  const rawQuery = first('q');
  const hasFacetFilters = FACET_FILTER_KEYS.some((key) => {
    const val = first(key);
    return Boolean(val && (key !== 'sort' || val !== 'newest') && (key !== 'limit' || val !== '12'));
  });

  let canonicalPath = '/san-pham';
  let title = 'Danh mục bài Tarot, Oracle & Lenormand chính hãng';
  let description =
    'Tất cả bộ bài Tarot, Oracle, Lenormand và phụ kiện chính hãng tại Whispering Woods. Lọc nhanh theo trình độ, hệ bài, mạ cạnh và tình trạng kho.';

  if (categoryItem) {
    canonicalPath = `/san-pham?category=${categoryItem.slug}`;
    const info = CATEGORY_SEO_MAP[categoryItem.slug];
    if (info) {
      title = info.title;
      description = info.description;
    }
  } else if (rawStudio) {
    canonicalPath = `/san-pham?studio=${encodeURIComponent(rawStudio)}`;
    title = `Bộ sưu tập ${rawStudio}`;
    description = `Các bộ bài Tarot & Oracle chính hãng thuộc bộ sưu tập ${rawStudio} tại Whispering Woods.`;
  }

  if (rawQuery) {
    title = `Tìm kiếm "${rawQuery}"`;
  }

  return {
    title,
    description,
    alternates: { canonical: canonicalPath },
    robots: hasFacetFilters ? NOINDEX_FOLLOW_ROBOTS : undefined,
    openGraph: {
      type: 'website',
      title: `${title} | ${SITE_NAME}`,
      description,
      url: canonicalPath,
      images: [{ url: DEFAULT_OG_IMAGE, width: 1200, height: 630, alt: title }],
    },
    twitter: {
      card: 'summary_large_image',
      title: `${title} | ${SITE_NAME}`,
      description,
      images: [DEFAULT_OG_IMAGE],
    },
  };
}

export function buildProductMetadata(product: ProductDetail | undefined, slug: string): Metadata {
  const canonicalPath = `/san-pham/${encodeURIComponent(product?.slug || slug)}`;
  if (!product) {
    return {
      title: 'Sản phẩm Tarot chính hãng',
      description: DEFAULT_DESCRIPTION,
      alternates: { canonical: canonicalPath },
    };
  }

  const title = product.publisher
    ? `${product.title} (${product.publisher})`
    : product.title;
  const fallbackDesc = [
    product.title,
    product.publisher ? `NXB ${product.publisher}` : null,
    product.author ? `tác giả ${product.author}` : null,
    'bài chính hãng tại Whispering Woods.',
  ]
    .filter(Boolean)
    .join(' — ');
  const description = truncateMetaDescription(
    product.shortSummary || product.storyMarkdown,
    160,
    fallbackDesc,
  );
  const coverUrl = resolveCoverMedia(product.media);
  const ogImage = coverUrl.startsWith('/assets/placeholders/') ? DEFAULT_OG_IMAGE : coverUrl;

  return {
    title,
    description,
    alternates: { canonical: canonicalPath },
    openGraph: {
      type: 'website',
      title: `${title} | ${SITE_NAME}`,
      description,
      url: canonicalPath,
      images: [{ url: ogImage, alt: product.title }],
    },
    twitter: {
      card: 'summary_large_image',
      title: `${title} | ${SITE_NAME}`,
      description,
      images: [ogImage],
    },
  };
}

export function buildComboMetadata(combo: Combo | undefined, slug: string): Metadata {
  const canonicalPath = `/combo/${encodeURIComponent(combo?.slug || slug)}`;
  if (!combo) {
    return {
      title: 'Combo Tarot chính hãng',
      description: 'Combo bài Tarot, Oracle và phụ kiện chính hãng tiết kiệm hơn tại Whispering Woods.',
      alternates: { canonical: canonicalPath },
    };
  }

  const title = `Combo ${combo.titleVi}`;
  const description = truncateMetaDescription(
    combo.description,
    160,
    `Combo ${combo.titleVi} chính hãng tại Whispering Woods — giá ưu đãi trọn bộ, minh bạch tình trạng kho.`,
  );
  const ogImage = combo.coverUrl || DEFAULT_OG_IMAGE;

  return {
    title,
    description,
    alternates: { canonical: canonicalPath },
    openGraph: {
      type: 'website',
      title: `${title} | ${SITE_NAME}`,
      description,
      url: canonicalPath,
      images: [{ url: ogImage, alt: combo.titleVi }],
    },
    twitter: {
      card: 'summary_large_image',
      title: `${title} | ${SITE_NAME}`,
      description,
      images: [ogImage],
    },
  };
}

export function buildPolicyMetadata(policy: PublicPolicy | undefined, slug: string): Metadata {
  const canonicalPath = `/chinh-sach/${encodeURIComponent(policy?.slug || slug)}`;
  const title = policy?.title || 'Chính sách cửa hàng';
  const description = truncateMetaDescription(
    policy?.bodyMarkdown,
    160,
    `${title} chính thức tại Whispering Woods — minh bạch quy định mua hàng, thanh toán, đổi trả và bảo mật.`,
  );

  return {
    title,
    description,
    alternates: { canonical: canonicalPath },
    openGraph: {
      type: 'article',
      title: `${title} | ${SITE_NAME}`,
      description,
      url: canonicalPath,
      images: [{ url: DEFAULT_OG_IMAGE, width: 1200, height: 630, alt: title }],
    },
    twitter: {
      card: 'summary_large_image',
      title: `${title} | ${SITE_NAME}`,
      description,
      images: [DEFAULT_OG_IMAGE],
    },
  };
}

export function buildNewsListMetadata(): Metadata {
  const title = 'Tin tức & Thông báo chương trình';
  const description =
    'Cập nhật chương trình ưu đãi, đợt Pre-order, thông báo hàng về và tin tức mới nhất từ Whispering Woods.';
  return {
    title,
    description,
    alternates: { canonical: '/tin-tuc' },
    openGraph: {
      type: 'website',
      title: `${title} | ${SITE_NAME}`,
      description,
      url: '/tin-tuc',
      images: [{ url: DEFAULT_OG_IMAGE, width: 1200, height: 630, alt: title }],
    },
    twitter: {
      card: 'summary_large_image',
      title: `${title} | ${SITE_NAME}`,
      description,
      images: [DEFAULT_OG_IMAGE],
    },
  };
}

export function buildPostMetadata(post: PublicPostDetail | undefined, slug: string): Metadata {
  const canonicalPath = `/tin-tuc/${encodeURIComponent(post?.slug || slug)}`;
  const title = post?.title || 'Tin tức cửa hàng';
  const description = truncateMetaDescription(
    post?.excerpt || post?.bodyMarkdown,
    160,
    `${title} — Thông báo chính thức từ Whispering Woods.`,
  );
  const ogImage = post?.coverImageUrl || DEFAULT_OG_IMAGE;

  return {
    title,
    description,
    alternates: { canonical: canonicalPath },
    openGraph: {
      type: 'article',
      title: `${title} | ${SITE_NAME}`,
      description,
      url: canonicalPath,
      publishedTime: post?.publishedAt,
      modifiedTime: post?.updatedAt,
      images: [{ url: ogImage, alt: title }],
    },
    twitter: {
      card: 'summary_large_image',
      title: `${title} | ${SITE_NAME}`,
      description,
      images: [ogImage],
    },
  };
}

export function buildPostStructuredData(
  post: PublicPostDetail | undefined,
  labels: { home: string; news: string },
  baseUrl = resolveSiteUrl(),
) {
  if (!post) return { articleJsonLd: null, breadcrumbJsonLd: null };
  const postPath = `/tin-tuc/${encodeURIComponent(post.slug)}`;
  const postUrl = toAbsoluteUrl(postPath, baseUrl);
  const articleJsonLd = {
    '@context': 'https://schema.org',
    '@type': 'Article',
    headline: post.title,
    description: truncateMetaDescription(post.excerpt || post.bodyMarkdown, 300, post.title),
    image: [toAbsoluteUrl(post.coverImageUrl || DEFAULT_OG_IMAGE, baseUrl)],
    datePublished: post.publishedAt,
    dateModified: post.updatedAt,
    mainEntityOfPage: postUrl,
    author: { '@type': 'Organization', name: SITE_NAME, url: baseUrl },
    publisher: {
      '@type': 'Organization',
      name: SITE_NAME,
      logo: { '@type': 'ImageObject', url: toAbsoluteUrl(SITE_LOGO_PATH, baseUrl) },
    },
  };
  const breadcrumbJsonLd = buildBreadcrumbJsonLd(
    [
      { name: labels.home, path: '/' },
      { name: labels.news, path: '/tin-tuc' },
      { name: post.title, path: postPath },
    ],
    baseUrl,
  );
  return { articleJsonLd, breadcrumbJsonLd };
}

export function buildOrganizationJsonLd(baseUrl = resolveSiteUrl()) {
  return {
    '@context': 'https://schema.org',
    '@type': 'Organization',
    name: SITE_NAME,
    url: baseUrl,
    logo: toAbsoluteUrl(SITE_LOGO_PATH, baseUrl),
    description: 'Shop bài Tarot, Oracle và Lenormand chính hãng tại Việt Nam.',
    email: 'whisperingwoods291225@gmail.com',
    telephone: '+84917040548',
    sameAs: ['https://www.facebook.com/profile.php?id=61585799369758'],
  };
}

export function buildWebSiteJsonLd(baseUrl = resolveSiteUrl()) {
  return {
    '@context': 'https://schema.org',
    '@type': 'WebSite',
    name: SITE_NAME,
    url: baseUrl,
    inLanguage: 'vi-VN',
    potentialAction: {
      '@type': 'SearchAction',
      target: {
        '@type': 'EntryPoint',
        urlTemplate: `${baseUrl.replace(/\/+$/, '')}/san-pham?q={search_term_string}`,
      },
      'query-input': 'required name=search_term_string',
    },
  };
}

export function buildBreadcrumbJsonLd(
  items: readonly { name: string; path: string }[],
  baseUrl = resolveSiteUrl(),
) {
  return {
    '@context': 'https://schema.org',
    '@type': 'BreadcrumbList',
    itemListElement: items.map((entry, idx) => ({
      '@type': 'ListItem',
      position: idx + 1,
      name: entry.name,
      item: toAbsoluteUrl(entry.path, baseUrl),
    })),
  };
}

export function schemaAvailability(stockMode: string): string {
  if (stockMode === 'IN_STOCK') return 'https://schema.org/InStock';
  if (stockMode === 'PRE_ORDER') return 'https://schema.org/PreOrder';
  if (stockMode === 'ORDER') return 'https://schema.org/BackOrder';
  return 'https://schema.org/OutOfStock';
}

export function buildComboStructuredData(
  combo: Combo | undefined,
  labels: { home: string; combos: string },
  baseUrl = resolveSiteUrl(),
) {
  if (!combo) return { comboJsonLd: null, breadcrumbJsonLd: null };
  const comboPath = `/combo/${encodeURIComponent(combo.slug)}`;
  const comboUrl = toAbsoluteUrl(comboPath, baseUrl);
  const comboJsonLd = {
    '@context': 'https://schema.org',
    '@type': 'Product',
    name: combo.titleVi,
    description: truncateMetaDescription(combo.description, 300, combo.titleVi),
    image: combo.coverUrl ? [toAbsoluteUrl(combo.coverUrl, baseUrl)] : undefined,
    url: comboUrl,
    offers: {
      '@type': 'Offer',
      url: comboUrl,
      priceCurrency: 'VND',
      price: combo.comboPrice,
      itemCondition: 'https://schema.org/NewCondition',
      availability: schemaAvailability(combo.effectiveStockMode),
    },
  };
  const breadcrumbJsonLd = buildBreadcrumbJsonLd(
    [
      { name: labels.home, path: '/' },
      { name: labels.combos, path: '/combo' },
      { name: combo.titleVi, path: comboPath },
    ],
    baseUrl,
  );
  return { comboJsonLd, breadcrumbJsonLd };
}
