import { createHash, randomUUID } from 'node:crypto';
import { Prisma, type User } from '@prisma/client';
import { z } from 'zod';
import { prisma } from '../lib/prisma';
import { AppError } from '../lib/errors';
import { parseSpreadsheet, buildSpreadsheet } from '../lib/excel';
import { int, slug, validateVariant, variantFields } from '../validators/admin.schema';
import {
  enqueueBackInStock,
  waitingRestockQuantity,
  lockInventoryProducts,
  disableUnavailableHighlights,
} from './catalog.service';

const columns = [
  'sku',
  'stockQuantity',
  'stockDelta',
  'price',
  'lowStockThreshold',
  'productId',
  'productSlug',
  'titleVi',
  'titleEn',
  'categoryCode',
  'variantSlug',
  'nameVi',
  'allowOrder',
  'isPreOrder',
  'etaText',
] as const;
const numberCell = z.union([z.number(), z.string().regex(/^\d+$/).transform(Number)]).pipe(int);
const optionalCell = <T extends z.ZodTypeAny>(schema: T) =>
  z.preprocess(
    (v) => (v === null || v === '' || v === undefined ? undefined : v),
    schema.optional(),
  );
const booleanCell = z.union([
  z.boolean(),
  z.enum(['true', 'false']).transform((v) => v === 'true'),
]);
const rowSchema = z
  .object({
    sku: z
      .string()
      .trim()
      .min(1)
      .max(255)
      .refine((v) => !/[\r\n\t]/.test(v)),
    stockQuantity: optionalCell(numberCell),
    stockDelta: optionalCell(
      z
        .union([
          z.number(),
          z
            .string()
            .regex(/^-?\d+$/)
            .transform(Number),
        ])
        .pipe(z.number().int().min(-2147483647).max(2147483647)),
    ),
    price: optionalCell(numberCell.pipe(int.min(1))),
    lowStockThreshold: optionalCell(numberCell),
    productId: optionalCell(z.string().uuid()),
    productSlug: optionalCell(slug),
    titleVi: optionalCell(z.string().min(1).max(255)),
    titleEn: optionalCell(z.string().min(1).max(255)),
    categoryCode: optionalCell(z.enum(['TAROT', 'ORACLE', 'LENORMAND', 'ACCESSORY', 'OTHER'])),
    variantSlug: optionalCell(slug),
    nameVi: optionalCell(z.string().min(1).max(255)),
    allowOrder: optionalCell(booleanCell),
    isPreOrder: optionalCell(booleanCell),
    etaText: optionalCell(z.string().min(1).max(255)),
  })
  .strict();
export interface ImportIssue {
  row: number;
  field: string;
  issue: string;
}
export async function importInventory(
  actor: User,
  buffer: Buffer,
  format: 'xlsx' | 'csv',
  dryRun: boolean,
  expectedSnapshotHash?: string,
) {
  const rows = await parseSpreadsheet(buffer, format);
  const errors: ImportIssue[] = [];
  const parsed: { row: number; data: z.infer<typeof rowSchema> }[] = [];
  const seen = new Set<string>();
  for (const row of rows) {
    const result = rowSchema.safeParse(row.values);
    if (!result.success) {
      errors.push(
        ...result.error.issues.map((i) => ({
          row: row.row,
          field: i.path.join('.') || 'row',
          issue: i.message,
        })),
      );
      continue;
    }
    if (seen.has(result.data.sku))
      errors.push({ row: row.row, field: 'sku', issue: 'SKU bị trùng trong file.' });
    seen.add(result.data.sku);
    parsed.push({ row: row.row, data: result.data });
  }
  return prisma
    .$transaction(
      async (tx) => {
        const existing = await tx.productVariant.findMany({
          where: { sku: { in: parsed.map((r) => r.data.sku) } },
          orderBy: { id: 'asc' },
        });
        if (!dryRun)
          await lockInventoryProducts(
            tx,
            existing.map((v) => v.id),
          );
        if (!dryRun && existing.length)
          await tx.$queryRaw(
            Prisma.sql`SELECT id FROM "ProductVariant" WHERE id IN (${Prisma.join(existing.map((v) => Prisma.sql`${v.id}::uuid`))}) ORDER BY id FOR UPDATE`,
          );
        const variants = new Map(
          (dryRun
            ? existing
            : await tx.productVariant.findMany({ where: { id: { in: existing.map((v) => v.id) } } })
          ).map((v) => [v.sku, v]),
        );
        const dryRunSnapshotHash = createHash('sha256')
          .update(
            JSON.stringify(
              parsed
                .map((r) => `${r.data.sku}:${variants.get(r.data.sku)?.stockQuantity ?? 'NEW'}`)
                .sort(),
            ),
          )
          .digest('hex');
        const products = await tx.product.findMany({
          where: {
            OR: [
              { id: { in: parsed.flatMap((r) => (r.data.productId ? [r.data.productId] : [])) } },
              {
                slug: {
                  in: parsed.flatMap((r) => (r.data.productSlug ? [r.data.productSlug] : [])),
                },
              },
            ],
          },
        });
        const categories = await tx.category.findMany();
        const occupiedVariants = await tx.productVariant.findMany({
          where: { productId: { in: products.map((p) => p.id) } },
          select: { id: true, productId: true, slug: true },
        });
        const newVariantKeys = new Set<string>();
        const changes: {
          row: number;
          sku: string;
          beforeStock: number | null;
          afterStock: number;
          beforePrice: number | null;
          afterPrice: number;
          beforeEtaText?: string | null;
          afterEtaText?: string | null;
          beforeAllowOrder?: boolean | null;
          afterAllowOrder?: boolean;
          beforeIsPreOrder?: boolean | null;
          afterIsPreOrder?: boolean;
          isNew: boolean;
          waitingRestockQty: number;
        }[] = [];
        for (const { row, data } of parsed) {
          const variant = variants.get(data.sku);
          if (data.stockDelta !== undefined) {
            if (data.stockQuantity !== undefined)
              errors.push({
                row,
                field: 'stockDelta',
                issue: 'Chỉ chọn stockQuantity hoặc stockDelta.',
              });
            data.stockQuantity = (variant?.stockQuantity ?? 0) + data.stockDelta;
          }
          const product =
            products.find((p) => p.id === data.productId) ??
            products.find((p) => p.slug === data.productSlug);
          if (data.productId && product?.id !== data.productId)
            errors.push({
              row,
              field: 'productId',
              issue: 'Sản phẩm không tồn tại hoặc không khớp productSlug.',
            });
          if (data.productSlug && product && product.slug !== data.productSlug)
            errors.push({
              row,
              field: 'productSlug',
              issue: 'productId và productSlug không khớp.',
            });
          if (variant && data.variantSlug && data.variantSlug !== variant.slug)
            errors.push({
              row,
              field: 'variantSlug',
              issue: 'Không đổi slug biến thể qua đồng bộ kho.',
            });
          if (!variant) {
            if (!data.variantSlug || !data.nameVi || !data.price)
              errors.push({ row, field: 'sku', issue: 'SKU mới cần variantSlug, nameVi, price.' });
            if (
              !product &&
              (!data.productSlug ||
                !data.titleVi ||
                !data.titleEn ||
                !data.categoryCode ||
                !categories.some((c) => c.code === data.categoryCode))
            )
              errors.push({
                row,
                field: 'productSlug',
                issue:
                  'SKU mới cần sản phẩm có sẵn hoặc productSlug, titleVi, titleEn, categoryCode.',
              });
            const key = `${product?.id ?? `new:${data.productSlug}`}:${data.variantSlug}`;
            if (
              newVariantKeys.has(key) ||
              occupiedVariants.some(
                (v) => v.productId === product?.id && v.slug === data.variantSlug,
              )
            )
              errors.push({
                row,
                field: 'variantSlug',
                issue: 'Slug biến thể bị trùng trong sản phẩm (DB hoặc file).',
              });
            newVariantKeys.add(key);
          } else if (
            (data.productId && data.productId !== variant.productId) ||
            (data.productSlug && product?.id !== variant?.productId && variant)
          )
            errors.push({
              row,
              field: 'productId',
              issue: 'Không thể chuyển SKU sang sản phẩm khác.',
            });
          try {
            const base = variant
              ? Object.fromEntries(
                  Object.keys(variantFields.shape).map((key) => [
                    key,
                    variant[key as keyof typeof variant],
                  ]),
                )
              : {
                  sku: data.sku,
                  slug: data.variantSlug ?? 'new',
                  nameVi: data.nameVi ?? 'new',
                  price: data.price ?? 1,
                };
            const merged = variantFields.parse({
              ...base,
              ...Object.fromEntries(
                [
                  'stockQuantity',
                  'price',
                  'lowStockThreshold',
                  'allowOrder',
                  'isPreOrder',
                  'etaText',
                ].flatMap((key) =>
                  data[key as keyof typeof data] === undefined
                    ? []
                    : [[key, data[key as keyof typeof data]]],
                ),
              ),
            });
            validateVariant(merged);
          } catch (e) {
            if (e instanceof z.ZodError)
              errors.push(
                ...e.issues.map((i) => ({ row, field: i.path.join('.'), issue: i.message })),
              );
            else throw e;
          }
          changes.push({
            row,
            sku: data.sku,
            beforeStock: variant?.stockQuantity ?? null,
            afterStock: data.stockQuantity ?? variant?.stockQuantity ?? 0,
            beforePrice: variant?.price ?? null,
            afterPrice: data.price ?? variant?.price ?? 0,
            beforeEtaText: variant?.etaText ?? null,
            afterEtaText: data.etaText !== undefined ? data.etaText : (variant?.etaText ?? null),
            beforeAllowOrder: variant?.allowOrder ?? null,
            afterAllowOrder: data.allowOrder ?? variant?.allowOrder ?? false,
            beforeIsPreOrder: variant?.isPreOrder ?? null,
            afterIsPreOrder: data.isPreOrder ?? variant?.isPreOrder ?? false,
            isNew: !variant,
            waitingRestockQty: variant ? await waitingRestockQuantity(tx, variant.id) : 0,
          });
        }
        if (errors.length || dryRun) {
          if (errors.length && !dryRun)
            throw new AppError(
              400,
              'EXCEL_VALIDATION_ERROR',
              'Bảng tính có lỗi; không ghi dữ liệu.',
              errors.map((e) => ({ field: `rows[${e.row}].${e.field}`, issue: e.issue })),
            );
          return { dryRun, errors, changes, imported: 0, dryRunSnapshotHash };
        }
        // All commits carry the dry-run snapshot, including delta imports and newly created SKUs.
        if (!dryRun && expectedSnapshotHash !== dryRunSnapshotHash)
          throw new AppError(
            409,
            'INVENTORY_CHANGED_SINCE_DRY_RUN',
            'Tồn kho đã thay đổi hoặc thiếu snapshot; hãy chạy lại dry-run.',
          );
        const batchId = randomUUID();
        const restockedIds: string[] = [];
        const defaultStudio = await tx.studio.upsert({
          where: { slug: 'other' },
          create: { slug: 'other', name: 'Studio khác', sortOrder: 9999, isActive: true },
          update: {},
        });
        for (const { data } of parsed) {
          const before = variants.get(data.sku);
          const values = {
            stockQuantity: data.stockQuantity ?? before?.stockQuantity ?? 0,
            price: data.price ?? before!.price,
            ...(data.lowStockThreshold !== undefined
              ? { lowStockThreshold: data.lowStockThreshold }
              : {}),
            ...(data.allowOrder !== undefined ? { allowOrder: data.allowOrder } : {}),
            ...(data.isPreOrder !== undefined ? { isPreOrder: data.isPreOrder } : {}),
            ...(data.etaText !== undefined ? { etaText: data.etaText } : {}),
          };
          let after;
          if (before)
            after = await tx.productVariant.update({ where: { id: before.id }, data: values });
          else {
            let product = products.find(
              (p) => p.id === data.productId || p.slug === data.productSlug,
            );
            if (!product) {
              product = await tx.product.create({
                data: {
                  slug: data.productSlug!,
                  categoryId: categories.find((c) => c.code === data.categoryCode)!.id,
                  studioId: defaultStudio.id,
                  publisher: defaultStudio.name,
                  titleVi: data.titleVi!,
                  titleEn: data.titleEn!,
                  translations: { create: { locale: 'vi', title: data.titleVi! } },
                },
              });
              products.push(product);
            }
            after = await tx.productVariant.create({
              data: {
                ...values,
                productId: product.id,
                sku: data.sku,
                slug: data.variantSlug!,
                nameVi: data.nameVi!,
              },
            });
          }
          await disableUnavailableHighlights(tx, [after.productId]);
          if (after.stockQuantity > (before?.stockQuantity ?? 0)) restockedIds.push(after.id);
          await tx.inventoryLog.create({
            data: {
              variantId: after.id,
              delta: after.stockQuantity - (before?.stockQuantity ?? 0),
              afterStock: after.stockQuantity,
              reason: 'EXCEL_SYNC',
              referenceId: batchId,
              actorId: actor.id,
            },
          });
        }
        await tx.auditLog.create({
          data: {
            actorId: actor.id,
            actorRole: actor.role,
            action: 'INVENTORY_IMPORT',
            entityType: 'InventoryBatch',
            entityId: batchId,
            afterJson: changes,
            reason: 'EXCEL_SYNC',
          },
        });
        return {
          dryRun: false,
          errors: [],
          changes,
          imported: parsed.length,
          restockedIds,
          dryRunSnapshotHash,
        };
      },
      { timeout: 60000 },
    )
    .then(async (result) => {
      if ('restockedIds' in result && result.restockedIds?.length) {
        enqueueBackInStock(result.restockedIds);
      }
      const { restockedIds: _restockedIds, ...payload } = result as typeof result & {
        restockedIds?: string[];
      };
      return payload;
    })
    .catch((e: unknown) => {
      if (
        e instanceof Prisma.PrismaClientKnownRequestError &&
        (e.code === 'P2002' || e.code === 'P2003')
      )
        throw new AppError(
          409,
          'EXCEL_CONFLICT',
          'Catalog vừa thay đổi; hãy chạy lại dry-run. Không ghi dữ liệu.',
        );
      throw e;
    });
}
export async function exportInventory(
  format: 'xlsx' | 'csv',
  options?: { template?: boolean; productIds?: string[] },
) {
  if (options?.template) {
    return buildSpreadsheet(
      columns,
      [
        {
          sku: 'SAMPLE-DECK-STD',
          stockQuantity: 10,
          stockDelta: '',
          price: 890000,
          lowStockThreshold: 3,
          productId: '',
          productSlug: 'sample-tarot-deck',
          titleVi: 'Bộ Bài Mẫu Tarot',
          titleEn: 'Sample Tarot Deck',
          categoryCode: 'TAROT',
          variantSlug: 'standard',
          nameVi: 'Bản Tiêu Chuẩn',
          allowOrder: false,
          isPreOrder: false,
          etaText: 'Có sẵn tại shop',
        },
      ],
      format,
    );
  }
  const variants = await prisma.productVariant.findMany({
    where: options?.productIds?.length ? { productId: { in: options.productIds } } : undefined,
    include: { product: { include: { category: true } } },
    orderBy: { sku: 'asc' },
  });
  return buildSpreadsheet(
    columns,
    variants.map((v) => ({
      sku: v.sku,
      stockQuantity: v.stockQuantity,
      price: v.price,
      lowStockThreshold: v.lowStockThreshold,
      productId: v.productId,
      productSlug: v.product.slug,
      titleVi: v.product.titleVi,
      titleEn: v.product.titleEn,
      categoryCode: v.product.category.code,
      variantSlug: v.slug,
      nameVi: v.nameVi,
      allowOrder: v.allowOrder,
      isPreOrder: v.isPreOrder,
      etaText: v.etaText,
    })),
    format,
  );
}
export async function adjustInventory(
  actor: User,
  variantId: string,
  delta: number,
  reason: string,
) {
  const result = await prisma.$transaction(async (tx) => {
    await lockInventoryProducts(tx, [variantId]);
    await tx.$queryRaw`SELECT id FROM "ProductVariant" WHERE id = ${variantId}::uuid FOR UPDATE`;
    const before = await tx.productVariant.findUnique({ where: { id: variantId } });
    if (!before) throw new AppError(404, 'VARIANT_NOT_FOUND', 'Không tìm thấy SKU.');
    const stock = before.stockQuantity + delta;
    if (stock < 0 || stock > 2147483647)
      throw new AppError(409, 'INSUFFICIENT_STOCK', 'Điều chỉnh vượt giới hạn tồn kho.');
    const variant = await tx.productVariant.update({
      where: { id: variantId },
      data: { stockQuantity: stock },
    });
    await disableUnavailableHighlights(tx, [variant.productId]);
    await tx.inventoryLog.create({
      data: { variantId, delta, afterStock: stock, reason, actorId: actor.id },
    });
    await tx.auditLog.create({
      data: {
        actorId: actor.id,
        actorRole: actor.role,
        action: 'INVENTORY_ADJUST',
        entityType: 'ProductVariant',
        entityId: variantId,
        beforeJson: { stockQuantity: before.stockQuantity },
        afterJson: { stockQuantity: stock },
        reason,
      },
    });
    return {
      variant: { ...variant, waitingRestockQty: await waitingRestockQuantity(tx, variantId) },
      restocked: delta > 0,
    };
  });
  if (result.restocked) enqueueBackInStock([variantId]);
  return result.variant;
}

export async function reserveInventory(
  tx: Prisma.TransactionClient,
  items: { variantId: string; quantity: number }[],
  referenceId: string,
  actorId?: string,
) {
  await lockInventoryProducts(
    tx,
    items.map((i) => i.variantId),
  );
  const quantities = new Map<string, number>();
  for (const item of items)
    quantities.set(item.variantId, (quantities.get(item.variantId) ?? 0) + item.quantity);
  for (const [variantId, quantity] of [...quantities].sort(([a], [b]) => a.localeCompare(b))) {
    if (!Number.isSafeInteger(quantity) || quantity <= 0 || quantity > 2147483647)
      throw new AppError(400, 'VALIDATION_ERROR', 'Số lượng không hợp lệ.');
    const changed = await tx.productVariant.updateMany({
      where: { id: variantId, isActive: true, stockQuantity: { gte: quantity } },
      data: { stockQuantity: { decrement: quantity } },
    });
    if (!changed.count)
      throw new AppError(409, 'INSUFFICIENT_STOCK', 'Tồn kho không đủ để giữ chỗ.');
    const variant = await tx.productVariant.findUniqueOrThrow({ where: { id: variantId } });
    await disableUnavailableHighlights(tx, [variant.productId]);
    await tx.inventoryLog.create({
      data: {
        variantId,
        delta: -quantity,
        afterStock: variant.stockQuantity,
        reason: 'RESERVE_ORDER',
        referenceId,
        actorId,
      },
    });
  }
}

// The caller holds the Order row lock; ledger totals also cover stock reserved later for ORDER items.
export async function releaseInventory(
  tx: Prisma.TransactionClient,
  referenceId: string,
  reason: string,
  actorId?: string,
) {
  const totals = await tx.inventoryLog.groupBy({
    by: ['variantId'],
    where: { referenceId },
    _sum: { delta: true },
    orderBy: { variantId: 'asc' },
  });
  for (const total of totals) {
    const quantity = -(total._sum.delta ?? 0);
    if (quantity <= 0) continue;
    const changed = await tx.productVariant.updateMany({
      where: { id: total.variantId, stockQuantity: { lte: 2147483647 - quantity } },
      data: { stockQuantity: { increment: quantity } },
    });
    if (!changed.count)
      throw new AppError(409, 'INVENTORY_OVERFLOW', 'Không thể hoàn tồn vượt giới hạn.');
    const variant = await tx.productVariant.findUniqueOrThrow({ where: { id: total.variantId } });
    await tx.inventoryLog.create({
      data: {
        variantId: total.variantId,
        delta: quantity,
        afterStock: variant.stockQuantity,
        reason,
        referenceId,
        actorId,
      },
    });
  }
}
