import { Prisma, type User } from '@prisma/client';
import { prisma } from '../../lib/prisma';
import { AppError } from '../../lib/errors';
import { productInclude } from '.././catalog.service';

export const jsonSnapshot = (value: unknown): Prisma.InputJsonValue =>
  JSON.parse(JSON.stringify(value));

export async function catalogAudit(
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

export async function catalogWrite<T>(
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

export async function lockProduct(tx: Prisma.TransactionClient, id: string) {
  await tx.$queryRaw`SELECT id FROM "Product" WHERE id = ${id}::uuid FOR UPDATE`;
  const product = await tx.product.findUnique({ where: { id }, include: productInclude });
  if (!product) throw new AppError(404, 'PRODUCT_NOT_FOUND', 'Không tìm thấy sản phẩm.');
  return product;
}

export async function validatePublication(tx: Prisma.TransactionClient, id: string) {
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
