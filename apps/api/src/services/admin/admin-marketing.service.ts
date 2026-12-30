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

export const adminBannerInclude = {
  post: {
    select: {
      id: true,
      slug: true,
      status: true,
      publishedAt: true,
      translations: { where: { locale: 'vi' as const }, select: { title: true } },
    },
  },
} satisfies Prisma.BannerInclude;

export type AdminBannerRow = Prisma.BannerGetPayload<{ include: typeof adminBannerInclude }>;

export function adminBannerView({ post, ...banner }: AdminBannerRow) {
  return {
    ...banner,
    linkUrl: post ? `/tin-tuc/${post.slug}` : banner.linkUrl,
    postSlug: post?.slug ?? null,
    postTitle: post?.translations[0]?.title ?? null,
    postStatus: post?.status ?? null,
  };
}

export async function saveBanner(
  actor: User,
  input: z.infer<typeof schema.bannerPatchSchema>,
  id?: string,
) {
  return catalogWrite(async (tx) => {
    const before = id
      ? await tx.banner.findUniqueOrThrow({ where: { id }, include: adminBannerInclude })
      : undefined;
    const effectivePostId = input.postId === undefined ? (before?.postId ?? null) : input.postId;
    if (effectivePostId) {
      const post = await tx.shopPost.findUnique({ where: { id: effectivePostId } });
      if (!post) throw new AppError(404, 'POST_NOT_FOUND', 'Không tìm thấy bài viết liên kết.');
    }
    const effectiveStartsAt =
      input.startsAt === undefined ? (before?.startsAt ?? null) : input.startsAt;
    const effectiveEndsAt = input.endsAt === undefined ? (before?.endsAt ?? null) : input.endsAt;
    if (effectiveStartsAt && effectiveEndsAt && effectiveEndsAt <= effectiveStartsAt) {
      throw new AppError(400, 'VALIDATION_ERROR', 'Thời gian kết thúc phải sau thời gian bắt đầu.');
    }
    if (id) {
      const { translations, ...scalar } = input;
      const after = await tx.banner.update({
        where: { id },
        data: {
          ...scalar,
          ...(effectivePostId ? { linkUrl: null } : {}),
          ...(translations !== undefined
            ? { translations: translations === null ? Prisma.DbNull : translations }
            : {}),
        },
        include: adminBannerInclude,
      });
      const view = adminBannerView(after);
      await catalogAudit(
        tx,
        actor,
        'BANNER_SAVE',
        'Banner',
        after.id,
        before ? adminBannerView(before) : undefined,
        view,
      );
      return view;
    }
    const parsed = schema.bannerSchema.parse(input);
    const { translations, ...scalar } = parsed;
    const after = await tx.banner.create({
      data: {
        ...scalar,
        ...(effectivePostId ? { linkUrl: null } : {}),
        ...(translations !== undefined
          ? { translations: translations === null ? Prisma.DbNull : translations }
          : {}),
      },
      include: adminBannerInclude,
    });
    const view = adminBannerView(after);
    await catalogAudit(tx, actor, 'BANNER_SAVE', 'Banner', after.id, undefined, view);
    return view;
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
