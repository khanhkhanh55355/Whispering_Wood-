import { cachedCatalog } from '../lib/cache';
import {
  confirmCloudinaryAssets,
  rememberCloudinaryAssets,
} from '../integrations/cloudinary.adapter';
import { Prisma, type ProductVariant, type Locale, type User } from '@prisma/client';
import type { z } from 'zod';
import type { catalogQuery, reviewSchema } from '../validators/catalog.schema';
import { prisma } from '../lib/prisma';
import { AppError } from '../lib/errors';
import { env } from '../config/env';
import { logger } from '../lib/logger';
import { sendEmail } from '../integrations/resend.adapter';

export const productInclude = {
  category: true,
  studio: true,
  translations: true,
  variants: { orderBy: { sortOrder: 'asc' as const } },
  media: { orderBy: { sortOrder: 'asc' as const } },
  tags: { include: { tag: true } },
} satisfies Prisma.ProductInclude;
export type ProductWithRelations = Prisma.ProductGetPayload<{ include: typeof productInclude }>;
export type StockVariant = Pick<
  ProductVariant,
  'stockQuantity' | 'allowOrder' | 'isPreOrder' | 'isActive'
>;
export function stockMode(
  variant: StockVariant,
): 'IN_STOCK' | 'ORDER' | 'PRE_ORDER' | 'OUT_OF_STOCK' {
  if (!variant.isActive) return 'OUT_OF_STOCK';
  if (variant.isPreOrder) return 'PRE_ORDER';
  if (variant.stockQuantity > 0) return 'IN_STOCK';
  return variant.allowOrder ? 'ORDER' : 'OUT_OF_STOCK';
}
export function variantPrice(
  variant: Pick<ProductVariant, 'price' | 'salePrice' | 'saleStartAt' | 'saleEndAt'>,
  now = new Date(),
) {
  const isOnSale =
    variant.salePrice !== null &&
    variant.salePrice < variant.price &&
    (!variant.saleStartAt || variant.saleStartAt <= now) &&
    (!variant.saleEndAt || variant.saleEndAt > now);
  return { isOnSale, effectivePrice: isOnSale ? variant.salePrice! : variant.price };
}
export function productView(product: ProductWithRelations, locale: Locale = 'vi', admin = false) {
  const translation =
    product.translations.find((t) => t.locale === locale) ??
    product.translations.find((t) => t.locale === 'vi');
  return {
    ...product,
    ratingAvg: Number(product.ratingAvg),
    title: translation?.title ?? product.titleVi,
    shortSummary: translation?.shortSummary ?? null,
    storyMarkdown: translation?.storyMarkdown ?? null,
    contentLocale: translation?.locale ?? ('vi' as Locale),
    variants: product.variants
      .filter((v) => admin || v.isActive)
      .map((v) => ({ ...v, stockMode: stockMode(v), ...variantPrice(v) })),
    tags: product.tags.map(({ tag }) => ({
      ...tag,
      name:
        (locale === 'en'
          ? tag.nameEn
          : locale === 'zh'
            ? tag.nameZh
            : locale === 'ko'
              ? tag.nameKo
              : tag.nameVi) || tag.nameVi,
    })),
  };
}
export const comboInclude = {
  items: {
    include: {
      variant: {
        include: {
          product: {
            select: { id: true, slug: true, titleVi: true, titleEn: true, isPublished: true },
          },
        },
      },
    },
  },
} satisfies Prisma.ComboInclude;
export type ComboWithRelations = Prisma.ComboGetPayload<{ include: typeof comboInclude }>;
export function comboAvailability(
  items: readonly {
    quantity: number;
    variant: StockVariant & { product?: { isPublished: boolean } };
  }[],
) {
  const effectiveStock = items.length
    ? Math.min(...items.map((i) => Math.floor(i.variant.stockQuantity / i.quantity)))
    : 0;
  const unavailable =
    items.length === 0 ||
    items.some(
      (i) =>
        !i.variant.isActive ||
        i.variant.product?.isPublished === false ||
        stockMode(i.variant) === 'OUT_OF_STOCK' ||
        (!i.variant.isPreOrder && !i.variant.allowOrder && i.variant.stockQuantity < i.quantity),
    );
  let effectiveStockMode: ReturnType<typeof stockMode>;
  if (unavailable) effectiveStockMode = 'OUT_OF_STOCK';
  else if (items.some((i) => i.variant.isPreOrder)) effectiveStockMode = 'PRE_ORDER';
  else if (effectiveStock > 0) effectiveStockMode = 'IN_STOCK';
  else effectiveStockMode = items.every((i) => i.variant.allowOrder) ? 'ORDER' : 'OUT_OF_STOCK';
  return {
    effectiveStock: effectiveStockMode === 'IN_STOCK' ? effectiveStock : 0,
    effectiveStockMode,
    showBuySeparately: effectiveStockMode === 'IN_STOCK',
  };
}
export const comboView = (combo: ComboWithRelations) => ({
  ...combo,
  ...comboAvailability(combo.items),
});

export function listProducts(query: z.infer<typeof catalogQuery>) {
  return cachedCatalog(`products:${JSON.stringify(query)}`, () => loadProducts(query));
}
async function loadProducts(query: z.infer<typeof catalogQuery>) {
  const now = new Date();
  const sale = Prisma.sql`(v."salePrice" IS NOT NULL AND v."salePrice" < v.price AND
    (v."saleStartAt" IS NULL OR v."saleStartAt" <= ${now}) AND (v."saleEndAt" IS NULL OR v."saleEndAt" > ${now}))`;
  const price = Prisma.sql`(CASE WHEN ${sale} THEN v."salePrice" ELSE v.price END)`;
  const filters: Prisma.Sql[] = [Prisma.sql`p."isPublished" = TRUE`];
  const like = (value: string) => `%${value.replace(/[\\%_]/g, (c) => `\\${c}`)}%`;
  if (query.q) {
    const q = like(query.q);
    filters.push(Prisma.sql`(p."titleVi" ILIKE ${q} OR p."titleEn" ILIKE ${q} OR
    EXISTS(SELECT 1 FROM "ProductTranslation" tr WHERE tr."productId"=p.id AND tr.title ILIKE ${q}) OR
    EXISTS(SELECT 1 FROM "ProductVariant" vs WHERE vs."productId"=p.id AND vs."isActive" AND vs.sku ILIKE ${q}))`);
  }
  if (query.category)
    filters.push(
      Prisma.sql`EXISTS(SELECT 1 FROM "Category" c WHERE c.id=p."categoryId" AND (c.slug=${query.category} OR c.code::text=${query.category}))`,
    );
  if (query.originCountry) filters.push(Prisma.sql`p."originCountry"::text=${query.originCountry}`);
  if (query.isOwnBrand !== undefined) filters.push(Prisma.sql`p."isOwnBrand"=${query.isOwnBrand}`);
  if (query.system) filters.push(Prisma.sql`p."tarotSystem"::text=${query.system}`);
  if (query.level) filters.push(Prisma.sql`p."skillLevel"::text=${query.level}`);
  for (const key of ['publisher', 'author', 'illustrator'] as const)
    if (query[key]) filters.push(Prisma.sql`${Prisma.raw(`p."${key}"`)} ILIKE ${like(query[key])}`);
  if (query.studio)
    filters.push(
      /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(query.studio)
        ? Prisma.sql`p."studioId"=${query.studio}::uuid`
        : Prisma.sql`EXISTS(SELECT 1 FROM "Studio" s WHERE s.id=p."studioId" AND s.slug=${query.studio})`,
    );
  for (const tag of query.tags ?? [])
    filters.push(
      Prisma.sql`EXISTS(SELECT 1 FROM "ProductTag" pt JOIN "Tag" t ON t.id=pt."tagId" WHERE pt."productId"=p.id AND t.slug=${tag})`,
    );
  if (query.slugs?.length) filters.push(Prisma.sql`p.slug IN (${Prisma.join(query.slugs)})`);
  if (query.collectorHighlight !== undefined)
    filters.push(Prisma.sql`p."isCollectorHighlight"=${query.collectorHighlight}`);
  if (query.collectorHighlight)
    filters.push(
      Prisma.sql`EXISTS(SELECT 1 FROM "ProductVariant" cv WHERE cv."productId"=p.id AND cv."isActive" AND NOT cv."isPreOrder" AND cv."stockQuantity">0)`,
    );
  const variant: Prisma.Sql[] = [Prisma.sql`v."productId"=p.id AND v."isActive"`];
  if (query.stockMode) {
    const modes = {
      IN_STOCK: Prisma.sql`NOT v."isPreOrder" AND v."stockQuantity">0`,
      PRE_ORDER: Prisma.sql`v."isPreOrder"`,
      ORDER: Prisma.sql`NOT v."isPreOrder" AND v."stockQuantity"<=0 AND v."allowOrder"`,
      OUT_OF_STOCK: Prisma.sql`NOT v."isPreOrder" AND v."stockQuantity"<=0 AND NOT v."allowOrder"`,
    };
    variant.push(modes[query.stockMode]);
  }
  if (query.onSale !== undefined) variant.push(Prisma.sql`${sale} = ${query.onSale}`);
  if (query.hasEdgeFinish !== undefined)
    variant.push(
      Prisma.sql`(LENGTH(BTRIM(COALESCE(v."edgeFinish",'')))>0) = ${query.hasEdgeFinish}`,
    );
  if (query.minPrice !== undefined) variant.push(Prisma.sql`${price} >= ${query.minPrice}`);
  if (query.maxPrice !== undefined) variant.push(Prisma.sql`${price} <= ${query.maxPrice}`);
  filters.push(
    Prisma.sql`EXISTS(SELECT 1 FROM "ProductVariant" v WHERE ${Prisma.join(variant, ' AND ')})`,
  );
  const where = Prisma.join(filters, ' AND ');
  const minPrice = Prisma.sql`(SELECT MIN(${price}) FROM "ProductVariant" v WHERE v."productId"=p.id AND v."isActive")`;
  const sorting = {
    newest: Prisma.sql`p."createdAt" DESC`,
    bestselling: Prisma.sql`p."soldCount" DESC`,
    price_asc: Prisma.sql`${minPrice} ASC`,
    price_desc: Prisma.sql`${minPrice} DESC`,
    collector_order: Prisma.sql`p."collectorSortOrder" ASC`,
  };
  return prisma.$transaction(
    async (tx) => {
      const totals = await tx.$queryRaw<{ total: bigint }[]>(
        Prisma.sql`SELECT COUNT(*)::bigint AS total FROM "Product" p WHERE ${where}`,
      );
      const ids = await tx.$queryRaw<{ id: string }[]>(
        Prisma.sql`SELECT p.id FROM "Product" p WHERE ${where} ORDER BY ${sorting[query.sort]},p.id ASC LIMIT ${query.limit} OFFSET ${(query.page - 1) * query.limit}`,
      );
      const rows = ids.length
        ? await tx.product.findMany({
            where: { id: { in: ids.map((p) => p.id) } },
            include: productInclude,
            take: query.limit,
          })
        : [];
      const products = new Map(rows.map((p) => [p.id, p]));
      return {
        data: ids.map((p) => productView(products.get(p.id)!, query.locale)),
        meta: { page: query.page, limit: query.limit, total: Number(totals[0]!.total) },
      };
    },
    { isolationLevel: 'RepeatableRead' },
  );
}
export function getProduct(slug: string, locale: Locale, reviewPage = 1, reviewLimit = 20) {
  return cachedCatalog(`product:${JSON.stringify([slug, locale, reviewPage, reviewLimit])}`, () =>
    loadProduct(slug, locale, reviewPage, reviewLimit),
  );
}
async function loadProduct(slug: string, locale: Locale, reviewPage: number, reviewLimit: number) {
  const product = await prisma.product.findFirst({
    where: { slug, isPublished: true },
    include: productInclude,
  });
  if (!product) throw new AppError(404, 'PRODUCT_NOT_FOUND', 'Không tìm thấy sản phẩm.');
  const [reviews, relatedCandidates, relatedComboRows, reviewTotal, studioCertificateRows] =
    await Promise.all([
      prisma.review.findMany({
        where: { productId: product.id, isVisible: true },
        orderBy: [{ createdAt: 'desc' }, { id: 'asc' }],
        skip: (reviewPage - 1) * reviewLimit,
        take: reviewLimit,
        select: {
          id: true,
          authorName: true,
          rating: true,
          comment: true,
          mediaUrls: true,
          isVerified: true,
          createdAt: true,
        },
      }),
      prisma.product.findMany({
        where: {
          isPublished: true,
          id: { not: product.id },
          OR: [{ tarotSystem: product.tarotSystem }, { categoryId: product.categoryId }],
        },
        include: productInclude,
        orderBy: [{ soldCount: 'desc' }, { createdAt: 'desc' }],
        take: 8,
      }),
      prisma.combo.findMany({
        where: { isPublished: true, items: { some: { variant: { productId: product.id } } } },
        include: comboInclude,
        orderBy: [{ createdAt: 'desc' }, { id: 'asc' }],
        take: 4,
      }),
      prisma.review.count({ where: { productId: product.id, isVisible: true } }),
      product.studioId && product.studio?.isActive
        ? prisma.studioCertificate.findMany({
            where: { studioId: product.studioId, isActive: true },
            include: publicCertificateInclude,
            orderBy: [{ sortOrder: 'asc' }, { createdAt: 'desc' }, { id: 'asc' }],
          })
        : Promise.resolve([]),
    ]);
  const rankedRelated = [...relatedCandidates]
    .sort((a, b) => {
      const score = (p: ProductWithRelations) =>
        (p.tarotSystem === product.tarotSystem ? 2 : 0) +
        (p.categoryId === product.categoryId ? 1 : 0);
      return score(b) - score(a) || b.soldCount - a.soldCount;
    })
    .slice(0, 4);
  return {
    ...productView(product, locale),
    reviews,
    reviewsMeta: { page: reviewPage, limit: reviewLimit, total: reviewTotal },
    relatedProducts: rankedRelated.map((p) => productView(p, locale)),
    relatedCombos: relatedComboRows.map(comboView),
    studioCertificates: studioCertificateRows.map(publicCertificateView),
  };
}
export async function subscribeBackInStock(
  variantId: string,
  email: string,
  locale: Locale,
  user?: User,
) {
  const variant = await prisma.productVariant.findUnique({
    where: { id: variantId },
    include: { product: { select: { isPublished: true } } },
  });
  if (!variant || !variant.isActive || !variant.product.isPublished)
    throw new AppError(404, 'VARIANT_NOT_FOUND', 'Không tìm thấy phiên bản sản phẩm.');
  if (stockMode(variant) !== 'OUT_OF_STOCK')
    throw new AppError(400, 'VARIANT_AVAILABLE', 'Phiên bản này hiện đã có thể đặt mua.');
  const normalizedEmail = email.trim().toLowerCase();
  const sub = await prisma.$transaction(async (tx) => {
    await tx.$queryRaw`SELECT pg_advisory_xact_lock(hashtextextended(${`restock:${normalizedEmail}`}, 0))::text`;
    const existing = await tx.backInStockSubscription.findUnique({
      where: { variantId_email: { variantId, email: normalizedEmail } },
    });
    if (!existing || existing.notifiedAt) {
      if (
        (await tx.backInStockSubscription.count({
          where: { email: normalizedEmail, notifiedAt: null },
        })) >= 20
      )
        throw new AppError(
          409,
          'BACK_IN_STOCK_LIMIT_REACHED',
          'Mỗi email chỉ được chờ tối đa 20 phiên bản.',
        );
    }
    return tx.backInStockSubscription.upsert({
      where: { variantId_email: { variantId, email: normalizedEmail } },
      create: {
        variantId,
        email: normalizedEmail,
        locale,
        userId: user?.id ?? null,
        notifiedAt: null,
      },
      update: { locale, notifiedAt: null, ...(user?.id ? { userId: user.id } : {}) },
    });
  });
  return { id: sub.id, variantId: sub.variantId, email: sub.email, subscribed: true };
}
export async function notifyBackInStock(variantIds: string[]) {
  const uniqueIds = [...new Set(variantIds)];
  if (!uniqueIds.length) return 0;
  const variants = await prisma.productVariant.findMany({
    where: {
      id: { in: uniqueIds },
      isActive: true,
      isPreOrder: false,
      stockQuantity: { gt: 0 },
      product: { isPublished: true },
    },
    include: { product: { select: { slug: true, titleVi: true, titleEn: true } } },
  });
  if (!variants.length) return 0;
  const origin = env.CORS_ORIGIN.split(',')[0]!.trim();
  let notified = 0;
  for (const variant of variants) {
    const subs = await prisma.backInStockSubscription.findMany({
      where: { variantId: variant.id, notifiedAt: null },
    });
    if (
      !subs.length ||
      variant.stockQuantity - (await waitingRestockQuantity(prisma, variant.id)) <= 0
    )
      continue;
    const now = new Date();
    const link = `${origin}/san-pham/${variant.product.slug}?variant=${encodeURIComponent(variant.slug)}`;
    for (const sub of subs) {
      const claimed = await prisma.backInStockSubscription.updateMany({
        where: { id: sub.id, notifiedAt: null },
        data: { notifiedAt: now },
      });
      if (!claimed.count) continue;
      try {
        await sendEmail('BACK_IN_STOCK', sub.email, {
          productTitle:
            sub.locale === 'en'
              ? variant.product.titleEn || variant.product.titleVi
              : variant.product.titleVi,
          variantName: sub.locale === 'en' ? variant.nameEn || variant.nameVi : variant.nameVi,
          link,
        });
        notified++;
      } catch (error) {
        await prisma.backInStockSubscription.updateMany({
          where: { id: sub.id, notifiedAt: now },
          data: { notifiedAt: null },
        });
        if (error instanceof AppError && error.code === 'BACK_IN_STOCK_DAILY_LIMIT')
          return notified;
        logger.error('back_in_stock_email_failed');
      }
    }
  }
  return notified;
}
export function listCombos(page: number, limit: number) {
  return cachedCatalog(`combos:${page}:${limit}`, () => loadlistCombos(page, limit));
}
async function loadlistCombos(page: number, limit: number) {
  const [combos, total] = await prisma.$transaction([
    prisma.combo.findMany({
      where: { isPublished: true },
      include: comboInclude,
      orderBy: [{ createdAt: 'desc' }, { id: 'asc' }],
      skip: (page - 1) * limit,
      take: limit,
    }),
    prisma.combo.count({ where: { isPublished: true } }),
  ]);
  return { data: combos.map(comboView), meta: { page, limit, total } };
}
export async function getCombo(slug: string) {
  const combo = await prisma.combo.findFirst({
    where: { slug, isPublished: true },
    include: comboInclude,
  });
  if (!combo) throw new AppError(404, 'COMBO_NOT_FOUND', 'Không tìm thấy Combo.');
  return comboView(combo);
}
const publicCertificateInclude = {
  studio: {
    select: {
      id: true,
      slug: true,
      name: true,
      isActive: true,
      _count: { select: { products: { where: { isPublished: true } } } },
    },
  },
} satisfies Prisma.StudioCertificateInclude;
type PublicCertificateRow = Prisma.StudioCertificateGetPayload<{
  include: typeof publicCertificateInclude;
}>;
function publicCertificateView({ studio, ...certificate }: PublicCertificateRow) {
  return {
    ...certificate,
    studio:
      studio && studio.isActive
        ? {
            id: studio.id,
            slug: studio.slug,
            name: studio.name,
            isActive: studio.isActive,
            productCount: studio._count.products,
          }
        : null,
  };
}
export function listCertificates(studio?: string) {
  return cachedCatalog(`certificates:${studio ?? 'all'}`, () => loadCertificates(studio));
}
async function loadCertificates(studio?: string) {
  const isUuid = studio
    ? /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(studio)
    : false;
  const rows = await prisma.studioCertificate.findMany({
    where: {
      isActive: true,
      ...(studio
        ? isUuid
          ? { studioId: studio }
          : { studio: { slug: studio, isActive: true } }
        : {}),
    },
    include: publicCertificateInclude,
    orderBy: [{ sortOrder: 'asc' }, { createdAt: 'desc' }, { id: 'asc' }],
  });
  return rows.map(publicCertificateView);
}
export function computeCampaignState(
  startsAt: Date | null,
  endsAt: Date | null,
  now = new Date(),
): 'UPCOMING' | 'ACTIVE' | 'ENDED' | null {
  if (!startsAt && !endsAt) return null;
  if (startsAt && now < startsAt) return 'UPCOMING';
  if (endsAt && now >= endsAt) return 'ENDED';
  return 'ACTIVE';
}

function publicPostVoucher(
  voucher: {
    id: string;
    code: string;
    discountType: 'PERCENT' | 'FIXED';
    discountValue: number;
    maxDiscount: number | null;
    minOrderValue: number;
    usageLimit: number | null;
    usedCount: number;
    startAt: Date;
    endAt: Date;
    isActive: boolean;
  } | null,
  now: Date,
) {
  if (!voucher) return null;
  if (!voucher.isActive || voucher.endAt <= now) return null;
  if (voucher.usageLimit !== null && voucher.usedCount >= voucher.usageLimit) return null;
  return {
    id: voucher.id,
    code: voucher.code,
    discountType: voucher.discountType,
    discountValue: voucher.discountValue,
    maxDiscount: voucher.maxDiscount,
    minOrderValue: voucher.minOrderValue,
    startAt: voucher.startAt,
    endAt: voucher.endAt,
  };
}

export function listPosts(query: {
  locale: Locale;
  type?: 'SALE' | 'PRE_ORDER' | 'RESTOCK' | 'NOTICE' | 'NEWS';
  page: number;
  limit: number;
}) {
  return cachedCatalog(`posts:${JSON.stringify(query)}`, () => loadListPosts(query));
}

async function loadListPosts(query: {
  locale: Locale;
  type?: 'SALE' | 'PRE_ORDER' | 'RESTOCK' | 'NOTICE' | 'NEWS';
  page: number;
  limit: number;
}) {
  const now = new Date();
  const where: Prisma.ShopPostWhereInput = {
    status: 'PUBLISHED',
    OR: [{ publishedAt: null }, { publishedAt: { lte: now } }],
    ...(query.type ? { type: query.type } : {}),
  };
  const [rows, total] = await prisma.$transaction([
    prisma.shopPost.findMany({
      where,
      select: {
        id: true,
        slug: true,
        type: true,
        coverImageUrl: true,
        publishedAt: true,
        startsAt: true,
        endsAt: true,
        createdAt: true,
        updatedAt: true,
        voucher: {
          select: {
            id: true,
            code: true,
            discountType: true,
            discountValue: true,
            maxDiscount: true,
            minOrderValue: true,
            usageLimit: true,
            usedCount: true,
            startAt: true,
            endAt: true,
            isActive: true,
          },
        },
        translations: {
          select: { locale: true, title: true, excerpt: true },
        },
      },
      orderBy: [
        { publishedAt: { sort: 'desc', nulls: 'last' } },
        { createdAt: 'desc' },
        { id: 'asc' },
      ],
      skip: (query.page - 1) * query.limit,
      take: query.limit,
    }),
    prisma.shopPost.count({ where }),
  ]);
  const data = rows.map((row) => {
    const tr =
      row.translations.find((t) => t.locale === query.locale) ??
      row.translations.find((t) => t.locale === 'vi') ??
      row.translations[0];
    return {
      id: row.id,
      slug: row.slug,
      type: row.type,
      coverImageUrl: row.coverImageUrl,
      title: tr?.title ?? row.slug,
      excerpt: tr?.excerpt ?? null,
      contentLocale: tr?.locale ?? ('vi' as Locale),
      publishedAt: row.publishedAt ?? row.createdAt,
      startsAt: row.startsAt,
      endsAt: row.endsAt,
      campaignState: computeCampaignState(row.startsAt, row.endsAt, now),
      hasActiveVoucher: publicPostVoucher(row.voucher, now) !== null,
      createdAt: row.createdAt,
      updatedAt: row.updatedAt,
    };
  });
  return { data, meta: { page: query.page, limit: query.limit, total } };
}

export function getPost(slug: string, locale: Locale) {
  return cachedCatalog(`post:${JSON.stringify([slug, locale])}`, () => loadGetPost(slug, locale));
}

async function loadGetPost(slug: string, locale: Locale) {
  const now = new Date();
  const post = await prisma.shopPost.findFirst({
    where: {
      slug,
      status: 'PUBLISHED',
      OR: [{ publishedAt: null }, { publishedAt: { lte: now } }],
    },
    include: {
      translations: true,
      voucher: {
        select: {
          id: true,
          code: true,
          discountType: true,
          discountValue: true,
          maxDiscount: true,
          minOrderValue: true,
          usageLimit: true,
          usedCount: true,
          startAt: true,
          endAt: true,
          isActive: true,
        },
      },
    },
  });
  if (!post) throw new AppError(404, 'POST_NOT_FOUND', 'Không tìm thấy bài viết.');
  const tr =
    post.translations.find((t) => t.locale === locale) ??
    post.translations.find((t) => t.locale === 'vi');
  if (!tr) throw new AppError(404, 'POST_NOT_FOUND', 'Bài viết chưa có nội dung tiếng Việt.');
  return {
    id: post.id,
    slug: post.slug,
    type: post.type,
    coverImageUrl: post.coverImageUrl,
    title: tr.title,
    excerpt: tr.excerpt,
    bodyMarkdown: tr.bodyMarkdown,
    contentLocale: tr.locale,
    ctaLabel: post.ctaLabel,
    ctaUrl: post.ctaUrl,
    publishedAt: post.publishedAt ?? post.createdAt,
    startsAt: post.startsAt,
    endsAt: post.endsAt,
    campaignState: computeCampaignState(post.startsAt, post.endsAt, now),
    voucher: publicPostVoucher(post.voucher, now),
    createdAt: post.createdAt,
    updatedAt: post.updatedAt,
  };
}

export function storeConfig() {
  return cachedCatalog('config', loadStoreConfig);
}
async function loadStoreConfig() {
  await ensureDefaultStudio();
  const now = new Date();
  const [settings, categories, rawBanners, studios] = await Promise.all([
    prisma.storeSetting.findUnique({ where: { id: 'default' } }),
    prisma.category.findMany({
      orderBy: [{ sortOrder: 'asc' }, { id: 'asc' }],
      include: { _count: { select: { products: { where: { isPublished: true } } } } },
    }),
    prisma.banner.findMany({
      where: {
        isActive: true,
        AND: [
          { OR: [{ startsAt: null }, { startsAt: { lte: now } }] },
          { OR: [{ endsAt: null }, { endsAt: { gt: now } }] },
        ],
      },
      include: {
        post: { select: { id: true, slug: true, status: true, publishedAt: true } },
      },
      orderBy: [{ sortOrder: 'asc' }, { id: 'asc' }],
    }),
    prisma.studio.findMany({
      where: { isActive: true },
      orderBy: [{ sortOrder: 'asc' }, { name: 'asc' }, { id: 'asc' }],
      include: { _count: { select: { products: { where: { isPublished: true } } } } },
    }),
  ]);
  const banners = rawBanners
    .filter((b) => {
      if (!b.postId) return true;
      if (!b.post || b.post.status !== 'PUBLISHED') return false;
      return !b.post.publishedAt || b.post.publishedAt <= now;
    })
    .map(({ post, ...banner }) => ({
      ...banner,
      linkUrl: post ? `/tin-tuc/${post.slug}` : banner.linkUrl,
      postSlug: post?.slug ?? null,
    }));
  return {
    isMaintenanceMode: settings?.isMaintenanceMode ?? false,
    maintenanceMessage: settings?.maintenanceMessage ?? null,
    messengerPageUrl: settings?.messengerPageUrl ?? null,
    banners,
    studios: studios.map(({ _count, ...studio }) => ({ ...studio, productCount: _count.products })),
    categories: categories.map(({ _count, ...category }) => ({
      ...category,
      productCount: _count.products,
    })),
  };
}
export function getPolicy(slug: string, locale: Locale) {
  return cachedCatalog(`policy:${JSON.stringify([slug, locale])}`, () =>
    loadgetPolicy(slug, locale),
  );
}
async function loadgetPolicy(slug: string, locale: Locale) {
  const policy = await prisma.policyPage.findUnique({
    where: { slug },
    include: { translations: true },
  });
  if (!policy) throw new AppError(404, 'POLICY_NOT_FOUND', 'Không tìm thấy chính sách.');
  const translation =
    policy.translations.find((t) => t.locale === locale) ??
    policy.translations.find((t) => t.locale === 'vi');
  if (!translation)
    throw new AppError(404, 'POLICY_NOT_FOUND', 'Chính sách chưa có nội dung tiếng Việt.');
  return {
    id: policy.id,
    slug: policy.slug,
    title: translation.title,
    bodyMarkdown: translation.bodyMarkdown,
    contentLocale: translation.locale,
    updatedAt: policy.updatedAt,
  };
}
export async function updateReviewRating(tx: Prisma.TransactionClient, productId: string) {
  const summary = await tx.review.aggregate({
    where: { productId, isVisible: true },
    _avg: { rating: true },
    _count: true,
  });
  await tx.product.update({
    where: { id: productId },
    data: { ratingAvg: summary._avg.rating ?? 0, ratingCount: summary._count },
  });
}
export async function createReview(
  user: User,
  productId: string,
  input: z.infer<typeof reviewSchema>,
) {
  return prisma
    .$transaction(async (tx) => {
      await tx.$queryRaw`SELECT id FROM "Product" WHERE id = ${productId}::uuid FOR UPDATE`;
      if (!(await tx.product.findFirst({ where: { id: productId, isPublished: true } })))
        throw new AppError(404, 'PRODUCT_NOT_FOUND', 'Không tìm thấy sản phẩm.');
      const purchased = await tx.orderItem.count({
        where: {
          variant: { productId },
          order: { userId: user.id, status: 'COMPLETED', paymentStatus: { not: 'REFUNDED' } },
        },
      });
      if (!purchased)
        throw new AppError(403, 'REVIEW_PURCHASE_REQUIRED', 'Chỉ khách đã mua mới được đánh giá.');
      if (await tx.review.findFirst({ where: { userId: user.id, productId } }))
        throw new AppError(409, 'REVIEW_ALREADY_EXISTS', 'Bạn đã đánh giá sản phẩm này.');
      await rememberCloudinaryAssets(tx, input.mediaUrls ?? []);
      const review = await tx.review.create({
        data: {
          ...input,
          userId: user.id,
          productId,
          authorName: user.fullName,
          isVerified: purchased > 0,
          isVisible: purchased > 0,
        },
      });
      await updateReviewRating(tx, productId);
      return {
        id: review.id,
        authorName: review.authorName,
        rating: review.rating,
        comment: review.comment,
        mediaUrls: review.mediaUrls,
        isVerified: review.isVerified,
        isVisible: review.isVisible,
        createdAt: review.createdAt,
      };
    })
    .then((review) => {
      confirmCloudinaryAssets(input.mediaUrls ?? []);
      return review;
    })
    .catch((error) => {
      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002')
        throw new AppError(409, 'REVIEW_ALREADY_EXISTS', 'Bạn đã đánh giá sản phẩm này.');
      throw error;
    });
}

export async function waitingRestockQuantity(
  tx: Pick<Prisma.TransactionClient, 'orderItem'>,
  variantId: string,
) {
  return (
    (
      await tx.orderItem.aggregate({
        where: {
          variantId,
          stockModeAtBuy: { not: 'IN_STOCK' },
          order: { status: 'WAITING_RESTOCK' },
        },
        _sum: { quantity: true },
      })
    )._sum.quantity ?? 0
  );
}
const restockQueue = new Set<string>();
let restockWorkers = 0;
const restockIdle: (() => void)[] = [];
export function enqueueBackInStock(ids: string[]) {
  ids.forEach((id) => restockQueue.add(id));
  setImmediate(pumpRestockQueue);
}
function pumpRestockQueue() {
  while (restockWorkers < 5 && restockQueue.size) {
    const id = restockQueue.values().next().value!;
    restockQueue.delete(id);
    restockWorkers++;
    void notifyBackInStock([id])
      .catch(() => logger.error('back_in_stock_job_failed'))
      .finally(() => {
        restockWorkers--;
        pumpRestockQueue();
        if (!restockWorkers && !restockQueue.size)
          restockIdle.splice(0).forEach((resolve) => resolve());
      });
  }
}
export async function drainBackInStockQueue() {
  if (!restockWorkers && !restockQueue.size) return;
  await new Promise<void>((resolve) => restockIdle.push(resolve));
}

export async function ensureDefaultStudio() {
  const found = await prisma.studio.findUnique({ where: { slug: 'other' } });
  return (
    found ??
    prisma.studio.upsert({
      where: { slug: 'other' },
      create: { slug: 'other', name: 'Studio khác', sortOrder: 9999, isActive: true },
      update: {},
    })
  );
}
// Product -> Variant lock order matches Admin and checkout. Different SKUs on one product
// must serialize, otherwise two transactions can each see the other SKU's pre-commit stock.
export async function lockInventoryProducts(tx: Prisma.TransactionClient, variantIds: string[]) {
  if (!variantIds.length) return;
  await tx.$queryRaw(Prisma.sql`SELECT p.id FROM "Product" p WHERE p.id IN
    (SELECT "productId" FROM "ProductVariant" WHERE id IN (${Prisma.join(variantIds.map((id) => Prisma.sql`${id}::uuid`))})) ORDER BY p.id FOR UPDATE`);
}
export async function disableUnavailableHighlights(
  tx: Prisma.TransactionClient,
  productIds: string[],
) {
  await tx.product.updateMany({
    where: {
      id: { in: [...new Set(productIds)] },
      isCollectorHighlight: true,
      variants: { none: { isActive: true, isPreOrder: false, stockQuantity: { gt: 0 } } },
    },
    data: { isCollectorHighlight: false },
  });
}
