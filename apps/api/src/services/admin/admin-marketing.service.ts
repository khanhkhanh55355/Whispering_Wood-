import { Prisma, type User } from '@prisma/client';
import { z } from 'zod';
import { AppError } from '../../lib/errors';
import * as schema from '../../validators/admin.schema';
import { catalogAudit, catalogWrite } from './admin-shared';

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
