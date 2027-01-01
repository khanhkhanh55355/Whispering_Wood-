import { signMediaUpload } from '../../integrations/cloudinary.adapter';
import { Prisma, type User } from '@prisma/client';
import { z } from 'zod';
import { prisma } from '../../lib/prisma';
import { AppError } from '../../lib/errors';
import * as schema from '../../validators/admin.schema';
import {
  productInclude,
  productView,
  stockMode,
  variantPrice,
  comboInclude,
  comboView,
  updateReviewRating,
  ensureDefaultStudio,
  disableUnavailableHighlights,
} from '.././catalog.service';
import { catalogAudit, catalogWrite, lockProduct, validatePublication } from './admin-shared';
import { adminBannerInclude, adminBannerView } from './admin-marketing.service';

export async function adminProduct(id: string) {
  const product = await prisma.product.findUnique({ where: { id }, include: productInclude });
  if (!product) throw new AppError(404, 'PRODUCT_NOT_FOUND', 'Không tìm thấy sản phẩm.');
  return productView(product, 'vi', true);
}

export async function createProduct(
  actor: User,
  input: z.infer<typeof schema.productCreateSchema>,
) {
  return catalogWrite(async (tx) => {
    await tx.$queryRaw`SELECT pg_advisory_xact_lock(5102017)::text`;
    const { variants, translations, media, tagIds, ...data } = input;
    data.publisher = await studioPublisher(tx, data.studioId ?? null);
    if (media?.some((m) => m.variantId))
      throw new AppError(
        400,
        'VALIDATION_ERROR',
        'Media lúc tạo sản phẩm chưa được gắn variantId; cập nhật media sau khi tạo biến thể.',
      );
    const product = await tx.product.create({
      data: {
        ...data,
        variants: variants ? { create: variants } : undefined,
        translations: translations ? { create: translations } : undefined,
        media: media ? { create: media } : undefined,
        tags: tagIds ? { create: tagIds.map((tagId) => ({ tagId })) } : undefined,
      },
      include: productInclude,
    });
    await validateCollector(tx, product.id);
    await validatePublication(tx, product.id);
    for (const variant of product.variants)
      if (variant.stockQuantity)
        await tx.inventoryLog.create({
          data: {
            variantId: variant.id,
            delta: variant.stockQuantity,
            afterStock: variant.stockQuantity,
            reason: 'CATALOG_CREATE',
            actorId: actor.id,
          },
        });
    await catalogAudit(tx, actor, 'PRODUCT_CREATE', 'Product', product.id, undefined, product);
    return productView(product, 'vi', true);
  });
}

export async function changeProduct(
  actor: User,
  id: string,
  input: z.infer<typeof schema.productPatchSchema>,
) {
  return catalogWrite(async (tx) => {
    await tx.$queryRaw`SELECT pg_advisory_xact_lock(5102017)::text`;
    const before = await lockProduct(tx, id);
    const publisher = await studioPublisher(
      tx,
      input.studioId === undefined ? before.studioId : input.studioId,
    );
    const data = {
      ...input,
      publisher,
      ...(input.isPublished === false && input.isCollectorHighlight !== true
        ? { isCollectorHighlight: false }
        : {}),
    };
    const after = await tx.product.update({ where: { id }, data, include: productInclude });
    await validateCollector(tx, id);
    await validatePublication(tx, id);
    await catalogAudit(tx, actor, 'PRODUCT_UPDATE', 'Product', id, before, after);
    return productView(after, 'vi', true);
  });
}

export async function deleteProduct(actor: User, id: string) {
  return catalogWrite(async (tx) => {
    const before = await lockProduct(tx, id);
    if (await tx.orderItem.count({ where: { variant: { productId: id } } }))
      throw new AppError(409, 'CATALOG_IN_USE', 'Sản phẩm có lịch sử đơn hàng; hãy tắt mở bán.');
    await tx.product.delete({ where: { id } });
    await catalogAudit(tx, actor, 'PRODUCT_DELETE', 'Product', id, before);
    return null;
  });
}

export async function createVariant(
  actor: User,
  productId: string,
  input: z.infer<typeof schema.variantCreateSchema>,
) {
  return catalogWrite(async (tx) => {
    await lockProduct(tx, productId);
    const variant = await tx.productVariant.create({ data: { ...input, productId } });
    if (variant.stockQuantity)
      await tx.inventoryLog.create({
        data: {
          variantId: variant.id,
          delta: variant.stockQuantity,
          afterStock: variant.stockQuantity,
          reason: 'CATALOG_CREATE',
          actorId: actor.id,
        },
      });
    await catalogAudit(
      tx,
      actor,
      'VARIANT_CREATE',
      'ProductVariant',
      variant.id,
      undefined,
      variant,
    );
    return variant;
  });
}

export async function changeVariant(
  actor: User,
  productId: string,
  id: string,
  input: z.infer<typeof schema.variantPatchSchema>,
) {
  const result = await catalogWrite(async (tx) => {
    await lockProduct(tx, productId);
    await tx.$queryRaw`SELECT id FROM "ProductVariant" WHERE id = ${id}::uuid FOR UPDATE`;
    const before = await tx.productVariant.findFirst({ where: { id, productId } });
    if (!before)
      throw new AppError(404, 'VARIANT_NOT_FOUND', 'Không tìm thấy biến thể của sản phẩm.');
    schema.validateVariant({ ...before, ...input });
    const after = await tx.productVariant.update({ where: { id }, data: input });
    await disableUnavailableHighlights(tx, [productId]);
    await validatePublication(tx, productId);
    await catalogAudit(tx, actor, 'VARIANT_UPDATE', 'ProductVariant', id, before, after);
    return after;
  });
  return result;
}

export async function deleteVariant(actor: User, productId: string, id: string) {
  return catalogWrite(async (tx) => {
    await lockProduct(tx, productId);
    const before = await tx.productVariant.findFirst({ where: { id, productId } });
    if (!before)
      throw new AppError(404, 'VARIANT_NOT_FOUND', 'Không tìm thấy biến thể của sản phẩm.');
    if (
      (await tx.orderItem.count({ where: { variantId: id } })) ||
      (await tx.comboItem.count({ where: { variantId: id } }))
    )
      throw new AppError(
        409,
        'CATALOG_IN_USE',
        'Biến thể có lịch sử đơn hàng hoặc đang thuộc Combo; hãy tắt hoạt động.',
      );
    await tx.productVariant.delete({ where: { id } });
    await disableUnavailableHighlights(tx, [productId]);
    await validatePublication(tx, productId);
    await catalogAudit(tx, actor, 'VARIANT_DELETE', 'ProductVariant', id, before);
    return null;
  });
}

export async function putTranslation(
  actor: User,
  id: string,
  locale: 'vi' | 'en',
  input: z.infer<typeof schema.translationSchema>,
) {
  return catalogWrite(async (tx) => {
    await lockProduct(tx, id);
    const before = await tx.productTranslation.findUnique({
      where: { productId_locale: { productId: id, locale } },
    });
    const after = await tx.productTranslation.upsert({
      where: { productId_locale: { productId: id, locale } },
      create: { ...input, productId: id, locale },
      update: input,
    });
    await catalogAudit(tx, actor, 'TRANSLATION_SAVE', 'Product', id, before, after);
    return after;
  });
}

export async function deleteTranslation(actor: User, id: string, locale: 'vi' | 'en') {
  return catalogWrite(async (tx) => {
    await lockProduct(tx, id);
    await tx.productTranslation.delete({ where: { productId_locale: { productId: id, locale } } });
    await catalogAudit(tx, actor, 'TRANSLATION_DELETE', 'Product', id, { locale });
    return null;
  });
}

export async function replaceProductMedia(
  actor: User,
  id: string,
  media: z.infer<typeof schema.mediaSchema>[],
) {
  return catalogWrite(async (tx) => {
    const before = await lockProduct(tx, id);
    const variantIds = media.flatMap((m) => (m.variantId ? [m.variantId] : []));
    if (variantIds.some((variantId) => !before.variants.some((v) => v.id === variantId)))
      throw new AppError(400, 'VALIDATION_ERROR', 'Media tham chiếu biến thể của sản phẩm khác.');
    await tx.productMedia.deleteMany({ where: { productId: id } });
    await tx.productMedia.createMany({
      data: media.map((m, index) => ({ ...m, productId: id, sortOrder: m.sortOrder ?? index })),
    });
    await validatePublication(tx, id);
    const after = await tx.productMedia.findMany({
      where: { productId: id },
      orderBy: { sortOrder: 'asc' },
    });
    await catalogAudit(tx, actor, 'PRODUCT_MEDIA_REPLACE', 'Product', id, before.media, after);
    return after;
  });
}

export async function replaceProductTags(actor: User, id: string, tagIds: string[]) {
  return catalogWrite(async (tx) => {
    const before = await lockProduct(tx, id);
    if (
      new Set(tagIds).size !== tagIds.length ||
      (await tx.tag.count({ where: { id: { in: tagIds } } })) !== tagIds.length
    )
      throw new AppError(400, 'VALIDATION_ERROR', 'Tag không tồn tại hoặc bị trùng.');
    await tx.productTag.deleteMany({ where: { productId: id } });
    await tx.productTag.createMany({ data: tagIds.map((tagId) => ({ productId: id, tagId })) });
    await catalogAudit(tx, actor, 'PRODUCT_TAGS_REPLACE', 'Product', id, before.tags, { tagIds });
    return { tagIds };
  });
}

export async function createCombo(actor: User, input: z.infer<typeof schema.comboCreateSchema>) {
  return catalogWrite(async (tx) => {
    const { items, ...data } = input;
    if (
      (await tx.productVariant.count({ where: { id: { in: items.map((i) => i.variantId) } } })) !==
      items.length
    )
      throw new AppError(400, 'VALIDATION_ERROR', 'Biến thể Combo không tồn tại.');
    const combo = await tx.combo.create({
      data: { ...data, items: { create: items } },
      include: comboInclude,
    });
    await catalogAudit(tx, actor, 'COMBO_CREATE', 'Combo', combo.id, undefined, combo);
    return comboView(combo);
  });
}

export async function changeCombo(
  actor: User,
  id: string,
  input: z.infer<typeof schema.comboPatchSchema>,
) {
  return catalogWrite(async (tx) => {
    await tx.$queryRaw`SELECT id FROM "Combo" WHERE id = ${id}::uuid FOR UPDATE`;
    const before = await tx.combo.findUniqueOrThrow({ where: { id }, include: comboInclude });
    const { items, ...data } = input;
    if (items) {
      if (
        (await tx.productVariant.count({
          where: { id: { in: items.map((i) => i.variantId) } },
        })) !== items.length
      )
        throw new AppError(400, 'VALIDATION_ERROR', 'Biến thể Combo không tồn tại.');
      await tx.comboItem.deleteMany({ where: { comboId: id } });
    }
    const after = await tx.combo.update({
      where: { id },
      data: { ...data, items: items ? { create: items } : undefined },
      include: comboInclude,
    });
    await catalogAudit(tx, actor, 'COMBO_UPDATE', 'Combo', id, before, after);
    return comboView(after);
  });
}

export async function deleteCombo(actor: User, id: string) {
  return catalogWrite(async (tx) => {
    const before = await tx.combo.findUniqueOrThrow({ where: { id }, include: comboInclude });
    if (await tx.orderItem.count({ where: { comboId: id } }))
      throw new AppError(409, 'CATALOG_IN_USE', 'Combo có lịch sử đơn hàng; hãy tắt mở bán.');
    await tx.combo.delete({ where: { id } });
    await catalogAudit(tx, actor, 'COMBO_DELETE', 'Combo', id, before);
    return null;
  });
}

export async function createCategory(actor: User, data: z.infer<typeof schema.categorySchema>) {
  return catalogWrite(async (tx) => {
    const after = await tx.category.create({ data });
    await catalogAudit(tx, actor, 'CATEGORY_CREATE', 'Category', after.id, undefined, after);
    return after;
  });
}

export async function changeCategory(
  actor: User,
  id: string,
  input: z.infer<typeof schema.categoryPatchSchema>,
) {
  return catalogWrite(async (tx) => {
    const before = await tx.category.findUniqueOrThrow({ where: { id } });
    const after = await tx.category.update({ where: { id }, data: input });
    await catalogAudit(tx, actor, 'CATEGORY_UPDATE', 'Category', id, before, after);
    return after;
  });
}

export async function moderateReview(actor: User, id: string, isVisible: boolean) {
  return catalogWrite(async (tx) => {
    const before = await tx.review.findUniqueOrThrow({ where: { id } });
    await lockProduct(tx, before.productId);
    const after = await tx.review.update({ where: { id }, data: { isVisible } });
    await updateReviewRating(tx, before.productId);
    await catalogAudit(tx, actor, 'REVIEW_MODERATE', 'Review', id, before, after);
    return after;
  });
}

export async function deleteReview(actor: User, id: string) {
  return catalogWrite(async (tx) => {
    const before = await tx.review.findUniqueOrThrow({ where: { id } });
    await lockProduct(tx, before.productId);
    await tx.review.delete({ where: { id } });
    await updateReviewRating(tx, before.productId);
    await catalogAudit(tx, actor, 'REVIEW_DELETE', 'Review', id, before);
    return null;
  });
}

export type CatalogResource =
  | 'products'
  | 'combos'
  | 'vouchers'
  | 'banners'
  | 'certificates'
  | 'tags'
  | 'categories'
  | 'policies'
  | 'reviews';

export async function listCatalogResource(resource: CatalogResource, page: number, limit: number) {
  const paging = { skip: (page - 1) * limit, take: limit };
  switch (resource) {
    case 'products': {
      const [rows, total] = await prisma.$transaction([
        prisma.product.findMany({
          ...paging,
          include: productInclude,
          orderBy: { createdAt: 'desc' },
        }),
        prisma.product.count(),
      ]);
      return { data: rows.map((p) => productView(p, 'vi', true)), meta: { page, limit, total } };
    }
    case 'combos': {
      const [rows, total] = await prisma.$transaction([
        prisma.combo.findMany({ ...paging, include: comboInclude, orderBy: { createdAt: 'desc' } }),
        prisma.combo.count(),
      ]);
      return { data: rows.map(comboView), meta: { page, limit, total } };
    }
    case 'vouchers': {
      const [rows, total] = await prisma.$transaction([
        prisma.voucher.findMany({ ...paging, orderBy: { createdAt: 'desc' } }),
        prisma.voucher.count(),
      ]);
      return { data: rows, meta: { page, limit, total } };
    }
    case 'banners': {
      const [rows, total] = await prisma.$transaction([
        prisma.banner.findMany({
          ...paging,
          include: adminBannerInclude,
          orderBy: [{ sortOrder: 'asc' }, { id: 'asc' }],
        }),
        prisma.banner.count(),
      ]);
      return { data: rows.map(adminBannerView), meta: { page, limit, total } };
    }
    case 'certificates': {
      const [rows, total] = await prisma.$transaction([
        prisma.studioCertificate.findMany({
          ...paging,
          include: { studio: { select: { id: true, slug: true, name: true, isActive: true } } },
          orderBy: [{ sortOrder: 'asc' }, { createdAt: 'desc' }, { id: 'asc' }],
        }),
        prisma.studioCertificate.count(),
      ]);
      return { data: rows, meta: { page, limit, total } };
    }
    case 'tags': {
      const [rows, total] = await prisma.$transaction([
        prisma.tag.findMany({ ...paging, orderBy: { slug: 'asc' } }),
        prisma.tag.count(),
      ]);
      return { data: rows, meta: { page, limit, total } };
    }
    case 'categories': {
      const rows = await prisma.category.findMany({
        orderBy: [{ sortOrder: 'asc' }, { id: 'asc' }],
      });
      return { data: rows, meta: { page: 1, limit: rows.length, total: rows.length } };
    }
    case 'policies': {
      const [rows, total] = await prisma.$transaction([
        prisma.policyPage.findMany({
          ...paging,
          include: { translations: true },
          orderBy: { slug: 'asc' },
        }),
        prisma.policyPage.count(),
      ]);
      return { data: rows, meta: { page, limit, total } };
    }
    case 'reviews': {
      const [rows, total] = await prisma.$transaction([
        prisma.review.findMany({
          ...paging,
          include: {
            product: { select: { id: true, slug: true, titleVi: true, titleEn: true } },
          },
          orderBy: { createdAt: 'desc' },
        }),
        prisma.review.count(),
      ]);
      return { data: rows, meta: { page, limit, total } };
    }
  }
}

export async function listAdminReviews(query: z.infer<typeof schema.adminReviewsQuery>) {
  const term = query.q?.trim();
  const where: Prisma.ReviewWhereInput = {
    ...(query.rating !== undefined ? { rating: query.rating } : {}),
    ...(query.isVisible !== undefined ? { isVisible: query.isVisible } : {}),
    ...(term
      ? {
          OR: [
            { authorName: { contains: term, mode: 'insensitive' } },
            { comment: { contains: term, mode: 'insensitive' } },
            { product: { titleVi: { contains: term, mode: 'insensitive' } } },
            { product: { titleEn: { contains: term, mode: 'insensitive' } } },
          ],
        }
      : {}),
  };
  const [rows, total] = await prisma.$transaction([
    prisma.review.findMany({
      where,
      include: {
        product: { select: { id: true, slug: true, titleVi: true, titleEn: true } },
      },
      orderBy: { createdAt: 'desc' },
      skip: (query.page - 1) * query.limit,
      take: query.limit,
    }),
    prisma.review.count({ where }),
  ]);
  return { data: rows, meta: { page: query.page, limit: query.limit, total } };
}

export async function getCatalogResource(resource: CatalogResource, id: string) {
  if (resource === 'products') return adminProduct(id);
  if (resource === 'combos') {
    const value = await prisma.combo.findUnique({ where: { id }, include: comboInclude });
    if (!value) throw new AppError(404, 'COMBO_NOT_FOUND', 'Không tìm thấy Combo.');
    return comboView(value);
  }
  const value =
    resource === 'vouchers'
      ? await prisma.voucher.findUnique({ where: { id } })
      : resource === 'banners'
        ? await prisma.banner
            .findUnique({ where: { id }, include: adminBannerInclude })
            .then((row) => (row ? adminBannerView(row) : null))
        : resource === 'certificates'
          ? await prisma.studioCertificate.findUnique({
              where: { id },
              include: { studio: { select: { id: true, slug: true, name: true, isActive: true } } },
            })
          : resource === 'tags'
            ? await prisma.tag.findUnique({ where: { id } })
            : resource === 'categories'
              ? await prisma.category.findUnique({ where: { id } })
              : resource === 'policies'
                ? await prisma.policyPage.findUnique({
                    where: { id },
                    include: { translations: true },
                  })
                : await prisma.review.findUnique({ where: { id } });
  if (!value) throw new AppError(404, 'CATALOG_NOT_FOUND', 'Không tìm thấy bản ghi.');
  return value;
}

export async function deleteCategory(): Promise<never> {
  throw new AppError(409, 'CATEGORY_REQUIRED', 'Năm danh mục hệ thống luôn phải tồn tại.');
}

export async function signAdminMedia(input: {
  scope?: 'product' | 'banner' | 'category' | 'certificate' | 'post';
  productId?: string;
  mimeType: string;
  sizeBytes: number;
}) {
  const scope = input.scope ?? 'product';
  let folder: string;
  if (scope === 'banner') folder = 'whispering/banners';
  else if (scope === 'category') folder = 'whispering/categories';
  else if (scope === 'certificate') folder = 'whispering/certificates';
  else if (scope === 'post') folder = 'whispering/posts';
  else {
    if (input.productId && !(await prisma.product.findUnique({ where: { id: input.productId } })))
      throw new AppError(404, 'PRODUCT_NOT_FOUND', 'Không tìm thấy sản phẩm.');
    folder = `whispering/products${input.productId ? `/${input.productId}` : ''}`;
  }
  return signMediaUpload(folder, input.mimeType, input.sizeBytes);
}

async function studioPublisher(tx: Prisma.TransactionClient, studioId: string | null) {
  if (!studioId) return null;
  const studio = await tx.studio.findUnique({ where: { id: studioId } });
  if (!studio) throw new AppError(404, 'STUDIO_NOT_FOUND', 'Không tìm thấy Studio.');
  return studio.name;
}
async function validateCollector(tx: Prisma.TransactionClient, id: string) {
  const product = await tx.product.findUniqueOrThrow({
    where: { id },
    include: {
      variants: { where: { isActive: true, isPreOrder: false, stockQuantity: { gt: 0 } }, take: 1 },
    },
  });
  if (
    product.isCollectorHighlight &&
    (!product.collectorBadge || !product.isPublished || !product.variants.length)
  )
    throw new AppError(
      400,
      'COLLECTOR_REQUIRES_IN_STOCK',
      'Trưng bày Collector cần nhãn và sản phẩm đang mở bán có tồn sẵn.',
    );
}
export async function listStudios(page: number, limit: number) {
  await ensureDefaultStudio();
  const [data, total] = await prisma.$transaction([
    prisma.studio.findMany({
      orderBy: [{ sortOrder: 'asc' }, { name: 'asc' }, { id: 'asc' }],
      skip: (page - 1) * limit,
      take: limit,
    }),
    prisma.studio.count(),
  ]);
  return { data, meta: { page, limit, total } };
}
export async function getStudio(id: string) {
  const studio = await prisma.studio.findUnique({ where: { id } });
  if (!studio) throw new AppError(404, 'STUDIO_NOT_FOUND', 'Không tìm thấy Studio.');
  return studio;
}
export async function createStudio(actor: User, input: z.infer<typeof schema.studioSchema>) {
  return catalogWrite(async (tx) => {
    try {
      if (
        await tx.studio.findFirst({
          where: {
            OR: [
              { name: { equals: input.name, mode: 'insensitive' } },
              { slug: { equals: input.slug, mode: 'insensitive' } },
            ],
          },
        })
      )
        throw new AppError(409, 'STUDIO_ALREADY_EXISTS', 'Tên hoặc slug Studio đã tồn tại.');
      const studio = await tx.studio.create({ data: input });
      await catalogAudit(tx, actor, 'STUDIO_CREATE', 'Studio', studio.id, undefined, studio);
      return studio;
    } catch (error) {
      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002')
        throw new AppError(409, 'STUDIO_ALREADY_EXISTS', 'Tên hoặc slug Studio đã tồn tại.');
      throw error;
    }
  });
}
export async function changeStudio(
  actor: User,
  id: string,
  input: z.infer<typeof schema.studioPatchSchema>,
) {
  return catalogWrite(async (tx) => {
    await tx.$queryRaw`SELECT pg_advisory_xact_lock(5102017)::text`;
    await tx.$queryRaw`SELECT id FROM "Studio" WHERE id = ${id}::uuid FOR UPDATE`;
    const before = await tx.studio.findUnique({ where: { id } });
    if (!before) throw new AppError(404, 'STUDIO_NOT_FOUND', 'Không tìm thấy Studio.');
    if (
      before.slug === 'other' &&
      (input.isActive === false || (input.slug !== undefined && input.slug !== 'other'))
    )
      throw new AppError(
        409,
        'STUDIO_DEFAULT_PROTECTED',
        'Studio mặc định phải giữ slug other và luôn hoạt động.',
      );
    try {
      if (
        await tx.studio.findFirst({
          where: {
            id: { not: id },
            OR: [
              ...(input.name
                ? [{ name: { equals: input.name, mode: 'insensitive' as const } }]
                : []),
              ...(input.slug
                ? [{ slug: { equals: input.slug, mode: 'insensitive' as const } }]
                : []),
            ],
          },
        })
      )
        throw new AppError(409, 'STUDIO_ALREADY_EXISTS', 'Tên hoặc slug Studio đã tồn tại.');
      const after = await tx.studio.update({ where: { id }, data: input });
      if (after.name !== before.name)
        await tx.product.updateMany({ where: { studioId: id }, data: { publisher: after.name } });
      await catalogAudit(tx, actor, 'STUDIO_UPDATE', 'Studio', id, before, after);
      return after;
    } catch (error) {
      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002')
        throw new AppError(409, 'STUDIO_ALREADY_EXISTS', 'Tên hoặc slug Studio đã tồn tại.');
      throw error;
    }
  });
}
export async function deleteStudio(): Promise<never> {
  throw new AppError(
    409,
    'STUDIO_DELETE_FORBIDDEN',
    'Không cho phép xóa cứng Studio để bảo toàn truy vết sản phẩm cũ; hãy tắt hoạt động isActive = false.',
  );
}

function activeSaleVariantWhere(now: Date): Prisma.ProductVariantWhereInput {
  return {
    isActive: true,
    salePrice: { not: null, lt: prisma.productVariant.fields.price },
    AND: [
      { OR: [{ saleStartAt: null }, { saleStartAt: { lte: now } }] },
      { OR: [{ saleEndAt: null }, { saleEndAt: { gt: now } }] },
    ],
  };
}

function lowOrOutVariantWhere(): Prisma.ProductVariantWhereInput {
  return {
    isActive: true,
    isPreOrder: false,
    allowOrder: false,
    OR: [
      { stockQuantity: { lte: 0 } },
      { stockQuantity: { lte: prisma.productVariant.fields.lowStockThreshold } },
    ],
  };
}

export async function listAdminProducts(query: z.infer<typeof schema.adminProductsQuery>) {
  const now = new Date();
  const { page, limit, q, categoryId, studioId, status, stockFilter, sort } = query;
  const conditions: Prisma.ProductWhereInput[] = [];
  if (q) {
    conditions.push({
      OR: [
        { titleVi: { contains: q, mode: 'insensitive' } },
        { titleEn: { contains: q, mode: 'insensitive' } },
        { slug: { contains: q, mode: 'insensitive' } },
        { author: { contains: q, mode: 'insensitive' } },
        { illustrator: { contains: q, mode: 'insensitive' } },
        {
          variants: {
            some: {
              OR: [
                { sku: { contains: q, mode: 'insensitive' } },
                { nameVi: { contains: q, mode: 'insensitive' } },
              ],
            },
          },
        },
      ],
    });
  }
  if (categoryId) conditions.push({ categoryId });
  if (studioId) conditions.push({ studioId });
  if (status === 'PUBLISHED') conditions.push({ isPublished: true });
  else if (status === 'DRAFT') conditions.push({ isPublished: false });

  if (stockFilter === 'IN_STOCK') {
    conditions.push({
      variants: { some: { isActive: true, isPreOrder: false, stockQuantity: { gt: 0 } } },
    });
  } else if (stockFilter === 'LOW_STOCK') {
    conditions.push({ variants: { some: lowOrOutVariantWhere() } });
  } else if (stockFilter === 'OUT_OF_STOCK') {
    conditions.push({
      OR: [
        { variants: { none: { isActive: true } } },
        {
          variants: {
            every: {
              OR: [
                { isActive: false },
                { isPreOrder: false, allowOrder: false, stockQuantity: { lte: 0 } },
              ],
            },
          },
        },
      ],
    });
  } else if (stockFilter === 'ORDER_OR_PREORDER') {
    conditions.push({
      variants: {
        some: {
          isActive: true,
          OR: [{ isPreOrder: true }, { allowOrder: true, stockQuantity: { lte: 0 } }],
        },
      },
    });
  } else if (stockFilter === 'ON_SALE') {
    conditions.push({ variants: { some: activeSaleVariantWhere(now) } });
  } else if (stockFilter === 'COLLECTOR') {
    conditions.push({ isCollectorHighlight: true });
  }

  const where: Prisma.ProductWhereInput = conditions.length ? { AND: conditions } : {};
  const countsPromise = prisma.$transaction([
    prisma.product.count(),
    prisma.product.count({ where: { isPublished: true } }),
    prisma.product.count({ where: { isPublished: false } }),
    prisma.product.count({ where: { variants: { some: lowOrOutVariantWhere() } } }),
    prisma.product.count({
      where: {
        variants: {
          some: {
            isActive: true,
            OR: [{ isPreOrder: true }, { allowOrder: true, stockQuantity: { lte: 0 } }],
          },
        },
      },
    }),
    prisma.product.count({ where: { variants: { some: activeSaleVariantWhere(now) } } }),
    prisma.product.count({ where: { isCollectorHighlight: true } }),
  ]);

  let rows;
  let total: number;
  if (sort === 'stock_asc') {
    const candidates = await prisma.product.findMany({
      where,
      select: {
        id: true,
        createdAt: true,
        variants: { where: { isActive: true }, select: { stockQuantity: true } },
      },
    });
    total = candidates.length;
    candidates.sort((a, b) => {
      const stockA = a.variants.length
        ? a.variants.reduce((sum, v) => sum + v.stockQuantity, 0)
        : Number.MAX_SAFE_INTEGER;
      const stockB = b.variants.length
        ? b.variants.reduce((sum, v) => sum + v.stockQuantity, 0)
        : Number.MAX_SAFE_INTEGER;
      if (stockA !== stockB) return stockA - stockB;
      return b.createdAt.getTime() - a.createdAt.getTime();
    });
    const pageIds = candidates.slice((page - 1) * limit, page * limit).map((c) => c.id);
    const hydrated = pageIds.length
      ? await prisma.product.findMany({ where: { id: { in: pageIds } }, include: productInclude })
      : [];
    const byId = new Map(hydrated.map((p) => [p.id, p]));
    rows = pageIds.map((id) => byId.get(id)).filter((p): p is NonNullable<typeof p> => Boolean(p));
  } else {
    const orderBy: Prisma.ProductOrderByWithRelationInput =
      sort === 'updated'
        ? { updatedAt: 'desc' }
        : sort === 'title_asc'
          ? { titleVi: 'asc' }
          : { createdAt: 'desc' };
    [rows, total] = await prisma.$transaction([
      prisma.product.findMany({
        where,
        skip: (page - 1) * limit,
        take: limit,
        include: productInclude,
        orderBy,
      }),
      prisma.product.count({ where }),
    ]);
  }

  const [all, published, draft, lowOrOutOfStock, orderOrPreOrder, onSale, collector] =
    await countsPromise;

  return {
    data: rows.map((p) => productView(p, 'vi', true)),
    meta: { page, limit, total },
    counts: { all, published, draft, lowOrOutOfStock, orderOrPreOrder, onSale, collector },
  };
}

export async function listAdminInventory(query: z.infer<typeof schema.adminInventoryQuery>) {
  const now = new Date();
  const { page, limit, q, categoryId, studioId, stockFilter, sort } = query;
  const conditions: Prisma.ProductVariantWhereInput[] = [];
  if (q) {
    conditions.push({
      OR: [
        { sku: { contains: q, mode: 'insensitive' } },
        { nameVi: { contains: q, mode: 'insensitive' } },
        { nameEn: { contains: q, mode: 'insensitive' } },
        { product: { titleVi: { contains: q, mode: 'insensitive' } } },
        { product: { titleEn: { contains: q, mode: 'insensitive' } } },
      ],
    });
  }
  if (categoryId) conditions.push({ product: { categoryId } });
  if (studioId) conditions.push({ product: { studioId } });

  if (stockFilter === 'IN_STOCK') {
    conditions.push({ isActive: true, isPreOrder: false, stockQuantity: { gt: 0 } });
  } else if (stockFilter === 'LOW_STOCK') {
    conditions.push({
      isActive: true,
      isPreOrder: false,
      stockQuantity: { gt: 0, lte: prisma.productVariant.fields.lowStockThreshold },
    });
  } else if (stockFilter === 'OUT_OF_STOCK') {
    conditions.push({
      isActive: true,
      isPreOrder: false,
      allowOrder: false,
      stockQuantity: { lte: 0 },
    });
  } else if (stockFilter === 'ORDER') {
    conditions.push({
      isActive: true,
      isPreOrder: false,
      allowOrder: true,
      stockQuantity: { lte: 0 },
    });
  } else if (stockFilter === 'PRE_ORDER') {
    conditions.push({ isActive: true, isPreOrder: true });
  } else if (stockFilter === 'ON_SALE') {
    conditions.push(activeSaleVariantWhere(now));
  } else if (stockFilter === 'WAITLIST') {
    conditions.push({ backInStockSubs: { some: { notifiedAt: null } } });
  } else if (stockFilter === 'INACTIVE') {
    conditions.push({ isActive: false });
  }

  const where: Prisma.ProductVariantWhereInput = conditions.length ? { AND: conditions } : {};
  const orderBy: Prisma.ProductVariantOrderByWithRelationInput =
    sort === 'stock_asc'
      ? { stockQuantity: 'asc' }
      : sort === 'stock_desc'
        ? { stockQuantity: 'desc' }
        : sort === 'price_asc'
          ? { price: 'asc' }
          : sort === 'price_desc'
            ? { price: 'desc' }
            : { sku: 'asc' };

  const [
    rows,
    total,
    allCount,
    lowStockCount,
    outOfStockCount,
    orderOrPreOrderCount,
    onSaleCount,
    waitlistCount,
    inactiveCount,
  ] = await prisma.$transaction([
    prisma.productVariant.findMany({
      where,
      skip: (page - 1) * limit,
      take: limit,
      orderBy,
      include: {
        product: {
          select: {
            id: true,
            slug: true,
            titleVi: true,
            titleEn: true,
            isPublished: true,
            category: { select: { id: true, code: true, slug: true } },
            studio: { select: { id: true, name: true, slug: true } },
            media: {
              orderBy: { sortOrder: 'asc' },
              take: 1,
              select: { url: true, mediaType: true },
            },
          },
        },
        _count: {
          select: { backInStockSubs: { where: { notifiedAt: null } } },
        },
      },
    }),
    prisma.productVariant.count({ where }),
    prisma.productVariant.count(),
    prisma.productVariant.count({
      where: {
        isActive: true,
        isPreOrder: false,
        stockQuantity: { gt: 0, lte: prisma.productVariant.fields.lowStockThreshold },
      },
    }),
    prisma.productVariant.count({
      where: { isActive: true, isPreOrder: false, allowOrder: false, stockQuantity: { lte: 0 } },
    }),
    prisma.productVariant.count({
      where: {
        isActive: true,
        OR: [{ isPreOrder: true }, { allowOrder: true, stockQuantity: { lte: 0 } }],
      },
    }),
    prisma.productVariant.count({ where: activeSaleVariantWhere(now) }),
    prisma.productVariant.count({
      where: { backInStockSubs: { some: { notifiedAt: null } } },
    }),
    prisma.productVariant.count({ where: { isActive: false } }),
  ]);

  return {
    data: rows.map(({ _count, product, ...variant }) => ({
      ...variant,
      ...variantPrice(variant, now),
      stockMode: stockMode(variant),
      waitingRestockQty: _count.backInStockSubs,
      product: {
        id: product.id,
        slug: product.slug,
        titleVi: product.titleVi,
        titleEn: product.titleEn,
        isPublished: product.isPublished,
        category: product.category,
        studio: product.studio,
        coverUrl:
          product.media.find((m) => m.mediaType === 'IMAGE')?.url ?? product.media[0]?.url ?? null,
      },
    })),
    meta: { page, limit, total },
    counts: {
      all: allCount,
      lowStock: lowStockCount,
      outOfStock: outOfStockCount,
      orderOrPreOrder: orderOrPreOrderCount,
      onSale: onSaleCount,
      waitlist: waitlistCount,
      inactive: inactiveCount,
    },
  };
}

export async function bulkUpdateProducts(
  actor: User,
  input: z.infer<typeof schema.bulkProductsSchema>,
) {
  return catalogWrite(async (tx) => {
    await tx.$queryRaw`SELECT pg_advisory_xact_lock(5102017)::text`;
    const products = await tx.product.findMany({
      where: { id: { in: input.productIds } },
      include: {
        variants: { select: { id: true, isActive: true } },
        media: { select: { id: true } },
        tags: { select: { tagId: true } },
      },
      orderBy: { id: 'asc' },
    });
    if (!products.length)
      throw new AppError(404, 'PRODUCT_NOT_FOUND', 'Không tìm thấy sản phẩm đã chọn.');

    const skipped: { id: string; titleVi: string; reason: string }[] = [];
    const updatedIds: string[] = [];

    if (input.action === 'PUBLISH') {
      for (const p of products) {
        const hasActiveVariant = p.variants.some((v) => v.isActive);
        const mediaCount = p.media.length;
        if (!hasActiveVariant) {
          skipped.push({ id: p.id, titleVi: p.titleVi, reason: 'Chưa có biến thể hoạt động.' });
          continue;
        }
        if (mediaCount < 3 || mediaCount > 100) {
          skipped.push({ id: p.id, titleVi: p.titleVi, reason: 'Cần từ 3 đến 100 ảnh/video.' });
          continue;
        }
        await tx.product.update({ where: { id: p.id }, data: { isPublished: true } });
        updatedIds.push(p.id);
      }
    } else if (input.action === 'UNPUBLISH') {
      await tx.product.updateMany({
        where: { id: { in: products.map((p) => p.id) } },
        data: { isPublished: false, isCollectorHighlight: false },
      });
      updatedIds.push(...products.map((p) => p.id));
    } else if (input.action === 'ADD_TAGS') {
      const tagIds = input.tagIds!;
      const validCount = await tx.tag.count({ where: { id: { in: tagIds } } });
      if (validCount !== tagIds.length)
        throw new AppError(400, 'VALIDATION_ERROR', 'Một hoặc nhiều Tag không tồn tại.');
      for (const p of products) {
        const existing = new Set(p.tags.map((t) => t.tagId));
        const toAdd = tagIds.filter((id) => !existing.has(id));
        if (existing.size + toAdd.length > 10) {
          skipped.push({ id: p.id, titleVi: p.titleVi, reason: 'Vượt quá giới hạn 10 Tag.' });
          continue;
        }
        if (toAdd.length) {
          await tx.productTag.createMany({
            data: toAdd.map((tagId) => ({ productId: p.id, tagId })),
          });
        }
        updatedIds.push(p.id);
      }
    } else if (input.action === 'REMOVE_TAGS') {
      const tagIds = input.tagIds!;
      await tx.productTag.deleteMany({
        where: { productId: { in: products.map((p) => p.id) }, tagId: { in: tagIds } },
      });
      updatedIds.push(...products.map((p) => p.id));
    } else if (input.action === 'SET_STUDIO') {
      const studio = await tx.studio.findUnique({ where: { id: input.studioId! } });
      if (!studio) throw new AppError(404, 'STUDIO_NOT_FOUND', 'Không tìm thấy Studio.');
      await tx.product.updateMany({
        where: { id: { in: products.map((p) => p.id) } },
        data: { studioId: studio.id, publisher: studio.name },
      });
      updatedIds.push(...products.map((p) => p.id));
    }

    await catalogAudit(
      tx,
      actor,
      'PRODUCTS_BULK_UPDATE',
      'Product',
      updatedIds[0] ?? 'bulk',
      undefined,
      {
        action: input.action,
        updatedIds,
        skipped,
        tagIds: input.tagIds,
        studioId: input.studioId,
      },
    );
    return { action: input.action, updatedCount: updatedIds.length, skipped };
  });
}

async function uniqueProductSlug(tx: Prisma.TransactionClient, baseSlug: string) {
  const stem = `${baseSlug}-copy`.slice(0, 190);
  for (let i = 1; i <= 500; i++) {
    const candidate = i === 1 ? stem : `${stem}-${i}`;
    if (!(await tx.product.findUnique({ where: { slug: candidate }, select: { id: true } }))) {
      return candidate;
    }
  }
  return `${stem}-${Date.now().toString(36)}`;
}

async function uniqueVariantSku(tx: Prisma.TransactionClient, baseSku: string, used: Set<string>) {
  const stem = `${baseSku}-COPY`.slice(0, 240);
  for (let i = 1; i <= 500; i++) {
    const candidate = i === 1 ? stem : `${stem}-${i}`;
    if (used.has(candidate)) continue;
    if (
      !(await tx.productVariant.findUnique({ where: { sku: candidate }, select: { id: true } }))
    ) {
      used.add(candidate);
      return candidate;
    }
  }
  const fallback = `${stem}-${Date.now().toString(36)}`;
  used.add(fallback);
  return fallback;
}

export async function duplicateProduct(actor: User, id: string) {
  return catalogWrite(async (tx) => {
    await tx.$queryRaw`SELECT pg_advisory_xact_lock(5102017)::text`;
    const source = await tx.product.findUnique({ where: { id }, include: productInclude });
    if (!source) throw new AppError(404, 'PRODUCT_NOT_FOUND', 'Không tìm thấy sản phẩm.');
    const slug = await uniqueProductSlug(tx, source.slug);
    const titleVi = `${source.titleVi} (Bản sao)`.slice(0, 255);
    const titleEn = `${source.titleEn} (Copy)`.slice(0, 255);
    const usedSkus = new Set<string>();
    const variantsData = [];
    for (const v of source.variants) {
      const sku = await uniqueVariantSku(tx, v.sku, usedSkus);
      variantsData.push({
        sku,
        slug: v.slug,
        nameVi: v.nameVi,
        nameEn: v.nameEn,
        price: v.price,
        salePrice: v.salePrice,
        saleStartAt: v.saleStartAt,
        saleEndAt: v.saleEndAt,
        stockQuantity: 0,
        lowStockThreshold: v.lowStockThreshold,
        allowOrder: v.allowOrder,
        isPreOrder: v.isPreOrder,
        etaText: v.etaText,
        etaDate: v.etaDate,
        isLimited: v.isLimited,
        cardCount: v.cardCount,
        cardSizeMm: v.cardSizeMm,
        paperGsm: v.paperGsm,
        cardFinish: v.cardFinish,
        edgeFinish: v.edgeFinish,
        boxType: v.boxType,
        guidebookType: v.guidebookType,
        guidebookLang: v.guidebookLang,
        warehouseCode: v.warehouseCode,
        isActive: v.isActive,
        sortOrder: v.sortOrder,
      });
    }
    const created = await tx.product.create({
      data: {
        categoryId: source.categoryId,
        slug,
        titleVi,
        titleEn,
        originCountry: source.originCountry,
        isOwnBrand: source.isOwnBrand,
        tarotSystem: source.tarotSystem,
        skillLevel: source.skillLevel,
        publisher: source.publisher,
        studioId: source.studioId,
        isCollectorHighlight: false,
        collectorBadge: null,
        collectorSortOrder: 0,
        author: source.author,
        illustrator: source.illustrator,
        freeGuidebookUrl: source.freeGuidebookUrl,
        isPublished: false,
        variants: variantsData.length ? { create: variantsData } : undefined,
        translations: source.translations.length
          ? {
              create: source.translations.map((tr) => ({
                locale: tr.locale,
                title: (tr.locale === 'vi' ? titleVi : titleEn).slice(0, 255),
                shortSummary: tr.shortSummary,
                storyMarkdown: tr.storyMarkdown,
              })),
            }
          : undefined,
        tags: source.tags.length
          ? { create: source.tags.map((t) => ({ tagId: t.tagId })) }
          : undefined,
      },
      include: productInclude,
    });
    await catalogAudit(
      tx,
      actor,
      'PRODUCT_DUPLICATE',
      'Product',
      created.id,
      { sourceId: id },
      created,
    );
    return productView(created, 'vi', true);
  });
}
