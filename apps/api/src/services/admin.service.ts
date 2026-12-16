import { signMediaUpload } from '../integrations/cloudinary.adapter';
import { Prisma, type User, type Role } from '@prisma/client';
import { z } from 'zod';
import type { accountCreateSchema, accountPatchSchema } from '../validators/admin.schema';
import { prisma } from '../lib/prisma';
import { AppError } from '../lib/errors';
import { hashPassword } from '../lib/crypto';
import { publicUser } from './auth.service';
import * as schema from '../validators/admin.schema';
import {
  productInclude,
  productView,
  comboInclude,
  comboView,
  updateReviewRating,
  notifyBackInStock,
} from './catalog.service';
import { publicOrder } from './orders.service';
import { buildOrderWhere, orderSavedViewCounts, exportOrdersCsv } from './staff.service';
export { exportOrdersCsv };
export async function dashboard() {
  const now = new Date();
  const thirtyDaysAgo = new Date(now.getTime() - 30 * 86400_000);
  const lowStockWhere: Prisma.ProductVariantWhereInput = {
    isActive: true,
    stockQuantity: { lte: prisma.productVariant.fields.lowStockThreshold },
  };
  const lateOrdersWhere: Prisma.OrderWhereInput = {
    hasOrderItem: true,
    expectedEtaDate: { lt: now },
    status: { in: ['PAID', 'CONFIRMED', 'WAITING_RESTOCK', 'PACKING'] },
  };
  const [
    payments,
    refunds,
    orders,
    totalOrders,
    cancelledOrders,
    refundedOrders,
    unmatchedPayments,
    lowStockRaw,
    lowStockCount,
    lateOrders,
    lateOrdersCount,
    sold30dRows,
    waitlistRows,
  ] = await prisma.$transaction(
    [
      prisma.paymentTransaction.groupBy({
        by: ['orderId'],
        _sum: { amount: true },
        orderBy: { orderId: 'asc' },
      }),
      prisma.refundRecord.groupBy({
        by: ['orderId'],
        _sum: { amount: true },
        orderBy: { orderId: 'asc' },
      }),
      prisma.order.findMany({ select: { id: true, finalAmount: true } }),
      prisma.order.count(),
      prisma.order.count({
        where: { status: { in: ['CANCELLED_EXPIRED', 'CANCELLED_BY_USER', 'CANCELLED_BY_ADMIN'] } },
      }),
      prisma.order.count({ where: { paymentStatus: { in: ['PARTIALLY_REFUNDED', 'REFUNDED'] } } }),
      prisma.unmatchedPayment.count({ where: { status: 'UNMATCHED' } }),
      prisma.productVariant.findMany({
        where: lowStockWhere,
        select: {
          id: true,
          productId: true,
          sku: true,
          nameVi: true,
          stockQuantity: true,
          lowStockThreshold: true,
          product: { select: { titleVi: true, titleEn: true } },
        },
        orderBy: { stockQuantity: 'asc' },
        take: 20,
      }),
      prisma.productVariant.count({ where: lowStockWhere }),
      prisma.order.findMany({
        where: lateOrdersWhere,
        select: {
          id: true,
          orderCode: true,
          status: true,
          expectedEtaDate: true,
          expectedEtaText: true,
        },
        orderBy: { expectedEtaDate: 'asc' },
        take: 20,
      }),
      prisma.order.count({ where: lateOrdersWhere }),
      prisma.orderItem.groupBy({
        by: ['variantId'],
        where: {
          order: {
            createdAt: { gte: thirtyDaysAgo },
            paymentStatus: { in: ['PAID', 'PARTIALLY_REFUNDED'] },
          },
        },
        _sum: { quantity: true },
        orderBy: { variantId: 'asc' },
      }),
      prisma.backInStockSubscription.groupBy({
        by: ['variantId'],
        where: { notifiedAt: null },
        _count: { _all: true },
        orderBy: { variantId: 'asc' },
      }),
    ],
    { isolationLevel: 'RepeatableRead' },
  );
  const sold30d = new Map(sold30dRows.map((row) => [row.variantId, row._sum?.quantity ?? 0]));
  const waitlist = new Map(
    waitlistRows.map((row) => [
      row.variantId,
      typeof row._count === 'object' && row._count ? (row._count._all ?? 0) : 0,
    ]),
  );
  const waitlistIds = [...waitlist.keys()].filter(
    (id) => (waitlist.get(id) ?? 0) > 0 && !lowStockRaw.some((v) => v.id === id),
  );
  const extraWaitlistVariants = waitlistIds.length
    ? await prisma.productVariant.findMany({
        where: { id: { in: waitlistIds }, isActive: true },
        select: {
          id: true,
          productId: true,
          sku: true,
          nameVi: true,
          stockQuantity: true,
          lowStockThreshold: true,
          product: { select: { titleVi: true, titleEn: true } },
        },
      })
    : [];
  const enrichVariant = (item: (typeof lowStockRaw)[number]) => {
    const soldLast30Days = sold30d.get(item.id) ?? 0;
    const daysOfCover =
      soldLast30Days > 0 ? Math.floor((item.stockQuantity / soldLast30Days) * 30) : null;
    const backInStockWaitlistCount = waitlist.get(item.id) ?? 0;
    return {
      id: item.id,
      productId: item.productId,
      productTitleVi: item.product.titleVi,
      productTitleEn: item.product.titleEn,
      sku: item.sku,
      nameVi: item.nameVi,
      stockQuantity: item.stockQuantity,
      lowStockThreshold: item.lowStockThreshold,
      soldLast30Days,
      daysOfCover,
      backInStockWaitlistCount,
    };
  };
  const lowStock = lowStockRaw.map(enrichVariant);
  const restockQueue = [...lowStock, ...extraWaitlistVariants.map(enrichVariant)]
    .sort(
      (a, b) =>
        b.backInStockWaitlistCount - a.backInStockWaitlistCount ||
        (a.daysOfCover ?? 99999) - (b.daysOfCover ?? 99999) ||
        a.stockQuantity - b.stockQuantity,
    )
    .slice(0, 25);
  const paid = new Map(payments.map((row) => [row.orderId, row._sum?.amount ?? 0]));
  const returned = new Map(refunds.map((row) => [row.orderId, row._sum?.amount ?? 0]));
  const netRevenue = orders.reduce(
    (sum, order) =>
      sum +
      Math.max(
        0,
        Math.min(order.finalAmount, (paid.get(order.id) ?? 0) - (returned.get(order.id) ?? 0)),
      ),
    0,
  );
  const netBankCash =
    payments.reduce((sum, row) => sum + (row._sum?.amount ?? 0), 0) -
    refunds.reduce((sum, row) => sum + (row._sum?.amount ?? 0), 0);
  return {
    netRevenue,
    netBankCash,
    totalOrders,
    cancelledOrders,
    refundedOrders,
    cancellationRate: totalOrders ? cancelledOrders / totalOrders : 0,
    refundRate: totalOrders ? refundedOrders / totalOrders : 0,
    unmatchedPayments,
    lowStock,
    lowStockCount,
    restockQueue,
    lateOrders,
    lateOrdersCount,
  };
}
export async function readOrders(query: {
  page: number;
  limit: number;
  status?: Prisma.OrderWhereInput['status'];
  q?: string;
  overdueEta?: boolean;
  from?: string;
  to?: string;
}) {
  const where = buildOrderWhere(query);
  const [[rows, total], counts] = await Promise.all([
    prisma.$transaction([
      prisma.order.findMany({
        where,
        include: { items: true },
        orderBy: [{ createdAt: 'desc' }, { id: 'asc' }],
        skip: (query.page - 1) * query.limit,
        take: query.limit,
      }),
      prisma.order.count({ where }),
    ]),
    orderSavedViewCounts(query),
  ]);
  return {
    data: rows.map(publicOrder),
    meta: { page: query.page, limit: query.limit, total },
    counts,
  };
}
export async function readOrder(id: string) {
  const order = await prisma.order.findUnique({ where: { id }, include: { items: true } });
  if (!order) throw new AppError(404, 'ORDER_LOOKUP_NOT_FOUND', 'Không tìm thấy đơn hàng.');
  return publicOrder(order);
}
export async function listAccounts(group: 'customers' | 'staff', page: number, limit: number) {
  const where = {
    role: group === 'customers' ? ('MEMBER' as Role) : { in: ['STAFF', 'ADMIN'] as Role[] },
    isDeleted: false,
  };
  const [users, total] = await prisma.$transaction([
    prisma.user.findMany({
      where,
      orderBy: { createdAt: 'desc' },
      skip: (page - 1) * limit,
      take: limit,
    }),
    prisma.user.count({ where }),
  ]);
  return { data: users.map(publicUser), meta: { page, limit, total } };
}

const jsonSnapshot = (value: unknown): Prisma.InputJsonValue => JSON.parse(JSON.stringify(value));
async function catalogAudit(
  tx: Prisma.TransactionClient,
  actor: User,
  action: string,
  entityType: string,
  entityId: string,
  before?: unknown,
  after?: unknown,
) {
  await tx.auditLog.create({
    data: {
      actorId: actor.id,
      actorRole: actor.role,
      action,
      entityType,
      entityId,
      ...(before === undefined ? {} : { beforeJson: jsonSnapshot(before) }),
      ...(after === undefined ? {} : { afterJson: jsonSnapshot(after) }),
    },
  });
}
async function catalogWrite<T>(
  operation: (tx: Prisma.TransactionClient) => Promise<T>,
): Promise<T> {
  try {
    return await prisma.$transaction(operation);
  } catch (e) {
    if (e instanceof Prisma.PrismaClientKnownRequestError) {
      if (e.code === 'P2002')
        throw new AppError(409, 'CATALOG_DUPLICATE', 'Slug, SKU hoặc mã đã tồn tại.');
      if (e.code === 'P2003')
        throw new AppError(409, 'CATALOG_IN_USE', 'Bản ghi đang được sử dụng; hãy ẩn thay vì xóa.');
      if (e.code === 'P2025')
        throw new AppError(404, 'CATALOG_NOT_FOUND', 'Không tìm thấy bản ghi.');
    }
    throw e;
  }
}
async function lockProduct(tx: Prisma.TransactionClient, id: string) {
  await tx.$queryRaw`SELECT id FROM "Product" WHERE id = ${id}::uuid FOR UPDATE`;
  const product = await tx.product.findUnique({ where: { id }, include: productInclude });
  if (!product) throw new AppError(404, 'PRODUCT_NOT_FOUND', 'Không tìm thấy sản phẩm.');
  return product;
}
async function validatePublication(tx: Prisma.TransactionClient, id: string) {
  const product = await tx.product.findUniqueOrThrow({
    where: { id },
    include: { media: true, variants: true },
  });
  if (
    product.isPublished &&
    (product.media.length < 3 ||
      product.media.length > 100 ||
      !product.variants.some((v) => v.isActive))
  )
    throw new AppError(
      400,
      'PRODUCT_PUBLICATION_INVALID',
      'Sản phẩm mở bán cần 3–100 media và ít nhất một biến thể hoạt động.',
    );
}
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
export async function createVoucher(actor: User, data: z.infer<typeof schema.voucherCreateSchema>) {
  return catalogWrite(async (tx) => {
    const voucher = await tx.voucher.create({
      data: { ...data, scopeTargetIds: data.scopeTargetIds ?? Prisma.DbNull },
    });
    await catalogAudit(tx, actor, 'VOUCHER_CREATE', 'Voucher', voucher.id, undefined, voucher);
    return voucher;
  });
}
export async function changeVoucher(
  actor: User,
  id: string,
  input: z.infer<typeof schema.voucherPatchSchema>,
) {
  return catalogWrite(async (tx) => {
    await tx.$queryRaw`SELECT id FROM "Voucher" WHERE id = ${id}::uuid FOR UPDATE`;
    const before = await tx.voucher.findUniqueOrThrow({ where: { id } });
    const targetIds =
      input.scopeTargetIds === undefined
        ? before.scopeTargetIds === null
          ? null
          : z.array(z.string().uuid()).parse(before.scopeTargetIds)
        : input.scopeTargetIds;
    schema.validateVoucher({
      ...before,
      ...input,
      scopeTargetIds: targetIds,
      excludeSaleItems: true,
    });
    const after = await tx.voucher.update({
      where: { id },
      data: { ...input, scopeTargetIds: targetIds ?? Prisma.DbNull },
    });
    await catalogAudit(tx, actor, 'VOUCHER_UPDATE', 'Voucher', id, before, after);
    return after;
  });
}
export async function deleteVoucher(actor: User, id: string) {
  return catalogWrite(async (tx) => {
    const before = await tx.voucher.findUniqueOrThrow({ where: { id } });
    if (await tx.order.count({ where: { voucherId: id } }))
      throw new AppError(409, 'CATALOG_IN_USE', 'Voucher đã được dùng; hãy tắt hoạt động.');
    await tx.voucher.delete({ where: { id } });
    await catalogAudit(tx, actor, 'VOUCHER_DELETE', 'Voucher', id, before);
    return null;
  });
}
export async function saveBanner(
  actor: User,
  input: z.infer<typeof schema.bannerPatchSchema>,
  id?: string,
) {
  return catalogWrite(async (tx) => {
    const before = id ? await tx.banner.findUniqueOrThrow({ where: { id } }) : undefined;
    if (id) {
      const { translations, ...scalar } = input;
      const after = await tx.banner.update({
        where: { id },
        data: {
          ...scalar,
          ...(translations !== undefined
            ? { translations: translations === null ? Prisma.DbNull : translations }
            : {}),
        },
      });
      await catalogAudit(tx, actor, 'BANNER_SAVE', 'Banner', after.id, before, after);
      return after;
    }
    const parsed = schema.bannerSchema.parse(input);
    const { translations, ...scalar } = parsed;
    const after = await tx.banner.create({
      data: {
        ...scalar,
        ...(translations !== undefined
          ? { translations: translations === null ? Prisma.DbNull : translations }
          : {}),
      },
    });
    await catalogAudit(tx, actor, 'BANNER_SAVE', 'Banner', after.id, before, after);
    return after;
  });
}
export async function deleteBanner(actor: User, id: string) {
  return catalogWrite(async (tx) => {
    const before = await tx.banner.delete({ where: { id } });
    await catalogAudit(tx, actor, 'BANNER_DELETE', 'Banner', id, before);
    return null;
  });
}
export async function saveTag(
  actor: User,
  input: z.infer<typeof schema.tagPatchSchema>,
  id?: string,
) {
  return catalogWrite(async (tx) => {
    const before = id ? await tx.tag.findUniqueOrThrow({ where: { id } }) : undefined;
    const after = id
      ? await tx.tag.update({ where: { id }, data: input })
      : await tx.tag.create({ data: schema.tagSchema.parse(input) });
    await catalogAudit(tx, actor, 'TAG_SAVE', 'Tag', after.id, before, after);
    return after;
  });
}
export async function deleteTag(actor: User, id: string) {
  return catalogWrite(async (tx) => {
    const before = await tx.tag.delete({ where: { id } });
    await catalogAudit(tx, actor, 'TAG_DELETE', 'Tag', id, before);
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
export async function savePolicy(
  actor: User,
  slug: string,
  input: z.infer<typeof schema.policySchema>,
) {
  return catalogWrite(async (tx) => {
    await tx.$queryRaw`SELECT pg_advisory_xact_lock(hashtext(${`policy:${slug}`}))::text`;
    const before = await tx.policyPage.findUnique({
      where: { slug },
      include: { translations: true },
    });
    if (!before && !input.translations.some((t) => t.locale === 'vi'))
      throw new AppError(400, 'VALIDATION_ERROR', 'Chính sách mới cần nội dung tiếng Việt.');
    const policy = await tx.policyPage.upsert({
      where: { slug },
      create: { slug },
      update: { updatedAt: new Date() },
    });
    for (const t of input.translations)
      await tx.policyTranslation.upsert({
        where: { policyPageId_locale: { policyPageId: policy.id, locale: t.locale } },
        create: { ...t, policyPageId: policy.id },
        update: { title: t.title, bodyMarkdown: t.bodyMarkdown },
      });
    const after = await tx.policyPage.findUniqueOrThrow({
      where: { id: policy.id },
      include: { translations: true },
    });
    await catalogAudit(tx, actor, 'POLICY_SAVE', 'PolicyPage', policy.id, before, after);
    return after;
  });
}
export async function deletePolicy(actor: User, id: string) {
  return catalogWrite(async (tx) => {
    const before = await tx.policyPage.delete({ where: { id }, include: { translations: true } });
    await catalogAudit(tx, actor, 'POLICY_DELETE', 'PolicyPage', id, before);
    return null;
  });
}
export const getSettings = () =>
  prisma.storeSetting.upsert({ where: { id: 'default' }, create: { id: 'default' }, update: {} });
export async function saveSettings(actor: User, input: z.infer<typeof schema.settingsSchema>) {
  return catalogWrite(async (tx) => {
    await tx.$queryRaw`SELECT pg_advisory_xact_lock(918032)::text`;
    const before = await tx.storeSetting.upsert({
      where: { id: 'default' },
      create: { id: 'default' },
      update: {},
    });
    const month = input.shopBirthdayMonth ?? before.shopBirthdayMonth,
      day = input.shopBirthdayDay ?? before.shopBirthdayDay;
    if (new Date(Date.UTC(2000, month - 1, day)).getUTCMonth() !== month - 1)
      throw new AppError(400, 'VALIDATION_ERROR', 'Ngày sinh nhật Shop không hợp lệ.');
    const { holidayDates, birthdayUserOffer, birthdayShopOffer, ...scalar } = input;
    const after = await tx.storeSetting.update({
      where: { id: 'default' },
      data: {
        ...scalar,
        holidayDates: holidayDates === null ? Prisma.DbNull : holidayDates,
        birthdayUserOffer: birthdayUserOffer === null ? Prisma.DbNull : birthdayUserOffer,
        birthdayShopOffer: birthdayShopOffer === null ? Prisma.DbNull : birthdayShopOffer,
      },
    });
    await catalogAudit(tx, actor, 'SETTINGS_UPDATE', 'StoreSetting', 'default', before, after);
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
export async function listAuditLogs(page: number, limit: number) {
  const [data, total] = await prisma.$transaction([
    prisma.auditLog.findMany({
      orderBy: { createdAt: 'desc' },
      skip: (page - 1) * limit,
      take: limit,
    }),
    prisma.auditLog.count(),
  ]);
  return { data, meta: { page, limit, total } };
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
export async function getAccount(group: 'customers' | 'staff', id: string) {
  const user = await prisma.user.findFirst({
    where: {
      id,
      role: group === 'customers' ? 'MEMBER' : { in: ['STAFF', 'ADMIN'] },
      isDeleted: false,
    },
  });
  if (!user) throw new AppError(404, 'ACCOUNT_NOT_FOUND', 'Tài khoản không tồn tại.');
  return publicUser(user);
}
export async function createAccount(
  actor: User,
  group: 'customers' | 'staff',
  input: z.infer<typeof accountCreateSchema>,
) {
  if (group === 'customers' && input.role)
    throw new AppError(400, 'VALIDATION_ERROR', 'Không thể thay đổi quyền thành viên.');
  const { password, role: requestedRole, ...profile } = input;
  const role = group === 'customers' ? 'MEMBER' : (requestedRole ?? 'STAFF');
  const passwordHash = await hashPassword(password);
  try {
    return await prisma.$transaction(async (tx) => {
      const user = await tx.user.create({
        data: { ...profile, role, passwordHash, mustChangePassword: role !== 'MEMBER' },
      });
      await tx.auditLog.create({
        data: {
          actorId: actor.id,
          actorRole: actor.role,
          action: 'ACCOUNT_CREATE',
          entityType: 'User',
          entityId: user.id,
          afterJson: JSON.parse(JSON.stringify(publicUser(user))),
        },
      });
      return publicUser(user);
    });
  } catch (e) {
    if (e instanceof Prisma.PrismaClientKnownRequestError && e.code === 'P2002')
      throw new AppError(409, 'EMAIL_ALREADY_EXISTS', 'Email đã được sử dụng.');
    throw e;
  }
}
export async function changeAccount(
  actor: User,
  group: 'customers' | 'staff',
  id: string,
  input: z.infer<typeof accountPatchSchema>,
  remove = false,
) {
  const passwordHash = input.password ? await hashPassword(input.password) : undefined;
  try {
    return await prisma.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT pg_advisory_xact_lock(918031)::text`;
      await tx.$queryRaw`SELECT id FROM "User" WHERE id = ${id}::uuid FOR UPDATE`;
      const before = await tx.user.findFirst({
        where: {
          id,
          role: group === 'customers' ? 'MEMBER' : { in: ['STAFF', 'ADMIN'] },
          isDeleted: false,
        },
      });
      if (!before) throw new AppError(404, 'ACCOUNT_NOT_FOUND', 'Tài khoản không tồn tại.');
      if (
        before.role === 'ADMIN' &&
        (remove || input.isSuspended || (input.role && input.role !== 'ADMIN'))
      ) {
        if (before.id === actor.id && input.role && input.role !== 'ADMIN')
          throw new AppError(
            400,
            'ADMIN_SELF_DEMOTION_FORBIDDEN',
            'Không thể tự hạ quyền quản trị.',
          );
        if (
          (await tx.user.count({
            where: { role: 'ADMIN', isDeleted: false, isSuspended: false, id: { not: id } },
          })) === 0
        )
          throw new AppError(
            400,
            'LAST_ADMIN_REQUIRED',
            'Không thể khóa hoặc hạ quyền Admin cuối cùng.',
          );
      }
      if (
        (group === 'customers' && input.role) ||
        (group === 'staff' && input.pointsAdjustment !== undefined)
      )
        throw new AppError(400, 'VALIDATION_ERROR', 'Trường không hợp lệ cho nhóm tài khoản.');
      const { password: _password, pointsAdjustment, reason, ...profile } = input;
      if (input.email && input.email !== before.email) {
        Object.assign(profile, { emailVerifiedAt: null, googleId: null });
      }
      const adjusted = before.availablePoints + (pointsAdjustment ?? 0);
      if (adjusted < 0 || adjusted > 2147483647)
        throw new AppError(400, 'INVALID_POINTS', 'Điểm không hợp lệ.');
      const user = await tx.user.update({
        where: { id },
        data: remove
          ? {
              email: `deleted-${id}@anonymized.invalid`,
              fullName: 'Tài khoản đã xóa',
              phone: null,
              birthday: null,
              passwordHash: null,
              googleId: null,
              isDeleted: true,
              deletedAt: new Date(),
              tokenVersion: { increment: 1 },
            }
          : {
              ...profile,
              ...(passwordHash
                ? { passwordHash, mustChangePassword: before.role !== 'MEMBER' }
                : {}),
              ...(pointsAdjustment !== undefined ? { availablePoints: adjusted } : {}),
              tokenVersion: { increment: 1 },
            },
      });
      if (pointsAdjustment)
        await tx.pointTransaction.create({
          data: { userId: id, type: 'ADMIN_ADJUST', points: pointsAdjustment, note: reason },
        });
      if (passwordHash || (input.email && input.email !== before.email))
        await tx.authToken.deleteMany({ where: { userId: id, usedAt: null } });
      if (remove) {
        await tx.address.deleteMany({ where: { userId: id } });
        await tx.authToken.deleteMany({ where: { userId: id } });
        await tx.cartItem.deleteMany({ where: { userId: id } });
      }
      await tx.auditLog.create({
        data: {
          actorId: actor.id,
          actorRole: actor.role,
          action: remove ? 'ACCOUNT_DELETE' : 'ACCOUNT_UPDATE',
          entityType: 'User',
          entityId: id,
          beforeJson: JSON.parse(JSON.stringify(publicUser(before))),
          afterJson: JSON.parse(JSON.stringify(publicUser(user))),
          reason,
        },
      });
      return publicUser(user);
    });
  } catch (e) {
    if (e instanceof Prisma.PrismaClientKnownRequestError && e.code === 'P2002')
      throw new AppError(409, 'EMAIL_ALREADY_EXISTS', 'Email đã được sử dụng.');
    throw e;
  }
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
