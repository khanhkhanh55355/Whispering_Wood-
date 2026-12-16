import { signMediaUpload } from '../../integrations/cloudinary.adapter';
import { type User } from '@prisma/client';
import { z } from 'zod';
import { prisma } from '../../lib/prisma';
import { AppError } from '../../lib/errors';
import * as schema from '../../validators/admin.schema';
import {
  productInclude,
  productView,
  comboInclude,
  comboView,
  updateReviewRating,
  notifyBackInStock,
} from '.././catalog.service';
import { catalogAudit, catalogWrite, lockProduct, validatePublication } from './admin-shared';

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
    const { variants, translations, media, tagIds, ...data } = input;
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
    const before = await lockProduct(tx, id);
    const after = await tx.product.update({ where: { id }, data: input, include: productInclude });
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
    await validatePublication(tx, productId);
    await catalogAudit(tx, actor, 'VARIANT_UPDATE', 'ProductVariant', id, before, after);
    return { after, restocked: before.stockQuantity <= 0 && after.stockQuantity > 0 };
  });
  if (result.restocked) await notifyBackInStock([id]);
  return result.after;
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
    await validatePublication(tx, productId);
    await catalogAudit(tx, actor, 'VARIANT_DELETE', 'ProductVariant', id, before);
    return null;
  });
}

export async function putTranslation(
  actor: User,
  id: string,
  locale: 'vi' | 'en' | 'zh' | 'ko',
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

export async function deleteTranslation(
  actor: User,
  id: string,
  locale: 'vi' | 'en' | 'zh' | 'ko',
) {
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
        prisma.banner.findMany({ ...paging, orderBy: [{ sortOrder: 'asc' }, { id: 'asc' }] }),
        prisma.banner.count(),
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
        prisma.review.findMany({ ...paging, orderBy: { createdAt: 'desc' } }),
        prisma.review.count(),
      ]);
      return { data: rows, meta: { page, limit, total } };
    }
  }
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
        ? await prisma.banner.findUnique({ where: { id } })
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
  scope?: 'product' | 'banner' | 'category';
  productId?: string;
  mimeType: string;
  sizeBytes: number;
}) {
  const scope = input.scope ?? 'product';
  let folder: string;
  if (scope === 'banner') folder = 'whispering/banners';
  else if (scope === 'category') folder = 'whispering/categories';
  else {
    if (input.productId && !(await prisma.product.findUnique({ where: { id: input.productId } })))
      throw new AppError(404, 'PRODUCT_NOT_FOUND', 'Không tìm thấy sản phẩm.');
    folder = `whispering/products${input.productId ? `/${input.productId}` : ''}`;
  }
  return signMediaUpload(folder, input.mimeType, input.sizeBytes);
}
