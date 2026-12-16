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

export async function listProducts(query: z.infer<typeof catalogQuery>) {
  const where: Prisma.ProductWhereInput = { isPublished: true };
  if (query.q)
    where.OR = [
      { titleVi: { contains: query.q, mode: 'insensitive' } },
      { titleEn: { contains: query.q, mode: 'insensitive' } },
      { translations: { some: { title: { contains: query.q, mode: 'insensitive' } } } },
      { variants: { some: { isActive: true, sku: { contains: query.q, mode: 'insensitive' } } } },
    ];
  if (query.category)
    where.category = {
      OR: [
        { slug: query.category },
        ...(['TAROT', 'ORACLE', 'LENORMAND', 'ACCESSORY', 'OTHER'].includes(query.category)
          ? [{ code: query.category as 'TAROT' | 'ORACLE' | 'LENORMAND' | 'ACCESSORY' | 'OTHER' }]
          : []),
      ],
    };
  if (query.originCountry) where.originCountry = query.originCountry;
  if (query.isOwnBrand !== undefined) where.isOwnBrand = query.isOwnBrand;
  if (query.system) where.tarotSystem = query.system;
  if (query.level) where.skillLevel = query.level;
  for (const key of ['publisher', 'author', 'illustrator'] as const)
    if (query[key]) where[key] = { contains: query[key], mode: 'insensitive' };
  if (query.tags?.length)
    where.AND = query.tags.map((tag) => ({ tags: { some: { tag: { slug: tag } } } }));
  const products = await prisma.product.findMany({
    where,
    include: productInclude,
    orderBy: [{ createdAt: 'desc' }, { id: 'asc' }],
  });
  const filtered = products.filter((p) =>
    p.variants.some((v) => {
      if (!v.isActive) return false;
      if (query.stockMode && stockMode(v) !== query.stockMode) return false;
      const priceInfo = variantPrice(v);
      if (query.onSale !== undefined && priceInfo.isOnSale !== query.onSale) return false;
      if (
        query.hasEdgeFinish !== undefined &&
        Boolean(v.edgeFinish?.trim()) !== query.hasEdgeFinish
      )
        return false;
      return (
        priceInfo.effectivePrice >= (query.minPrice ?? 0) &&
        priceInfo.effectivePrice <= (query.maxPrice ?? 2147483647)
      );
    }),
  );
  const minPrice = (p: ProductWithRelations) =>
    Math.min(...p.variants.filter((v) => v.isActive).map((v) => variantPrice(v).effectivePrice));
  if (query.sort === 'bestselling') filtered.sort((a, b) => b.soldCount - a.soldCount);
  if (query.sort === 'price_asc') filtered.sort((a, b) => minPrice(a) - minPrice(b));
  if (query.sort === 'price_desc') filtered.sort((a, b) => minPrice(b) - minPrice(a));
  return {
    data: filtered
      .slice((query.page - 1) * query.limit, query.page * query.limit)
      .map((p) => productView(p, query.locale)),
    meta: { page: query.page, limit: query.limit, total: filtered.length },
  };
}
export async function getProduct(slug: string, locale: Locale) {
  const product = await prisma.product.findFirst({
    where: { slug, isPublished: true },
    include: productInclude,
  });
  if (!product) throw new AppError(404, 'PRODUCT_NOT_FOUND', 'Không tìm thấy sản phẩm.');
  const [reviews, relatedCandidates, relatedComboRows] = await Promise.all([
    prisma.review.findMany({
      where: { productId: product.id, isVisible: true },
      orderBy: { createdAt: 'desc' },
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
    relatedProducts: rankedRelated.map((p) => productView(p, locale)),
    relatedCombos: relatedComboRows.map(comboView),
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
  const sub = await prisma.backInStockSubscription.upsert({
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
  return { id: sub.id, variantId: sub.variantId, email: sub.email, subscribed: true };
}
export async function notifyBackInStock(variantIds: string[]) {
  const uniqueIds = [...new Set(variantIds)];
  if (!uniqueIds.length) return 0;
  const variants = await prisma.productVariant.findMany({
    where: {
      id: { in: uniqueIds },
      isActive: true,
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
    if (!subs.length) continue;
    const now = new Date();
    const link = `${origin}/san-pham/${variant.product.slug}?variant=${encodeURIComponent(variant.slug)}`;
    for (const sub of subs) {
      const claimed = await prisma.backInStockSubscription.updateMany({
        where: { id: sub.id, notifiedAt: null },
        data: { notifiedAt: now },
      });
      if (!claimed.count) continue;
      notified += 1;
      try {
        await sendEmail('BACK_IN_STOCK', sub.email, {
          productTitle:
            sub.locale === 'en'
              ? variant.product.titleEn || variant.product.titleVi
              : variant.product.titleVi,
          variantName: sub.locale === 'en' ? variant.nameEn || variant.nameVi : variant.nameVi,
          link,
        });
      } catch {
        logger.error('back_in_stock_email_failed');
      }
    }
  }
  return notified;
}
export async function listCombos(page: number, limit: number) {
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
export async function storeConfig() {
  const [settings, categories, banners] = await Promise.all([
    prisma.storeSetting.findUnique({ where: { id: 'default' } }),
    prisma.category.findMany({
      orderBy: [{ sortOrder: 'asc' }, { id: 'asc' }],
      include: { _count: { select: { products: { where: { isPublished: true } } } } },
    }),
    prisma.banner.findMany({
      where: { isActive: true },
      orderBy: [{ sortOrder: 'asc' }, { id: 'asc' }],
    }),
  ]);
  return {
    isMaintenanceMode: settings?.isMaintenanceMode ?? false,
    maintenanceMessage: settings?.maintenanceMessage ?? null,
    messengerPageUrl: settings?.messengerPageUrl ?? null,
    b2bHotline: settings?.b2bHotline ?? null,
    banners,
    categories: categories.map(({ _count, ...category }) => ({
      ...category,
      productCount: _count.products,
    })),
  };
}
export async function getPolicy(slug: string, locale: Locale) {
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
  return prisma.$transaction(async (tx) => {
    await tx.$queryRaw`SELECT id FROM "Product" WHERE id = ${productId}::uuid FOR UPDATE`;
    if (!(await tx.product.findFirst({ where: { id: productId, isPublished: true } })))
      throw new AppError(404, 'PRODUCT_NOT_FOUND', 'Không tìm thấy sản phẩm.');
    const purchased = await tx.orderItem.count({
      where: { variant: { productId }, order: { userId: user.id, status: 'COMPLETED' } },
    });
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
  });
}
