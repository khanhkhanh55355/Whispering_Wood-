import { Prisma, type User } from '@prisma/client';
import { z } from 'zod';
import { prisma } from '../../lib/prisma';
import { AppError } from '../../lib/errors';
import * as schema from '../../validators/admin.schema';
import { catalogAudit, catalogWrite } from './admin-shared';

const certificateInclude = {
  studio: { select: { id: true, slug: true, name: true, isActive: true } },
} satisfies Prisma.StudioCertificateInclude;

export async function saveCertificate(
  actor: User,
  input: z.infer<typeof schema.certificatePatchSchema>,
  id?: string,
) {
  return catalogWrite(async (tx) => {
    const before = id
      ? await tx.studioCertificate.findUniqueOrThrow({ where: { id }, include: certificateInclude })
      : undefined;
    if (input.studioId) {
      const studio = await tx.studio.findUnique({ where: { id: input.studioId } });
      if (!studio) throw new AppError(404, 'STUDIO_NOT_FOUND', 'Không tìm thấy Studio.');
    }
    if (id) {
      const { translations, ...scalar } = input;
      const after = await tx.studioCertificate.update({
        where: { id },
        data: {
          ...scalar,
          ...(translations !== undefined
            ? { translations: translations === null ? Prisma.DbNull : translations }
            : {}),
        },
        include: certificateInclude,
      });
      await catalogAudit(
        tx,
        actor,
        'CERTIFICATE_UPDATE',
        'StudioCertificate',
        after.id,
        before,
        after,
      );
      return after;
    }
    const parsed = schema.certificateSchema.parse(input);
    const { translations, ...scalar } = parsed;
    const after = await tx.studioCertificate.create({
      data: {
        ...scalar,
        ...(translations !== undefined
          ? { translations: translations === null ? Prisma.DbNull : translations }
          : {}),
      },
      include: certificateInclude,
    });
    await catalogAudit(
      tx,
      actor,
      'CERTIFICATE_CREATE',
      'StudioCertificate',
      after.id,
      undefined,
      after,
    );
    return after;
  });
}

export async function deleteCertificate(actor: User, id: string) {
  return catalogWrite(async (tx) => {
    const before = await tx.studioCertificate.delete({
      where: { id },
      include: certificateInclude,
    });
    await catalogAudit(tx, actor, 'CERTIFICATE_DELETE', 'StudioCertificate', id, before);
    return null;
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

const adminPostInclude = {
  translations: { orderBy: { locale: 'asc' } },
  voucher: {
    select: {
      id: true,
      code: true,
      discountType: true,
      discountValue: true,
      maxDiscount: true,
      minOrderValue: true,
      startAt: true,
      endAt: true,
      isActive: true,
      usageLimit: true,
      usedCount: true,
    },
  },
  _count: { select: { banners: { where: { isActive: true } } } },
} satisfies Prisma.ShopPostInclude;

type AdminPostRow = Prisma.ShopPostGetPayload<{ include: typeof adminPostInclude }>;

function adminPostView({ _count, ...post }: AdminPostRow) {
  return {
    ...post,
    activeBannerCount: _count.banners,
  };
}

export async function listAdminPosts(query: z.infer<typeof schema.adminPostsQuery>) {
  const where: Prisma.ShopPostWhereInput = {
    ...(query.status ? { status: query.status } : {}),
    ...(query.type ? { type: query.type } : {}),
    ...(query.q
      ? {
          OR: [
            { slug: { contains: query.q, mode: 'insensitive' } },
            {
              translations: {
                some: { title: { contains: query.q, mode: 'insensitive' } },
              },
            },
          ],
        }
      : {}),
  };
  const [rows, total] = await prisma.$transaction([
    prisma.shopPost.findMany({
      where,
      include: adminPostInclude,
      orderBy: [{ updatedAt: 'desc' }, { createdAt: 'desc' }, { id: 'asc' }],
      skip: (query.page - 1) * query.limit,
      take: query.limit,
    }),
    prisma.shopPost.count({ where }),
  ]);
  return { data: rows.map(adminPostView), meta: { page: query.page, limit: query.limit, total } };
}

export async function getAdminPost(id: string) {
  const post = await prisma.shopPost.findUnique({ where: { id }, include: adminPostInclude });
  if (!post) throw new AppError(404, 'POST_NOT_FOUND', 'Không tìm thấy bài viết.');
  return adminPostView(post);
}

function slugifyVietnameseTitle(value: string): string {
  const base = value
    .replace(/[đĐ]/g, 'd')
    .normalize('NFD')
    .replace(/\p{Diacritic}/gu, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 180)
    .replace(/-+$/, '');
  return base || 'tin-tuc';
}

async function allocateUniquePostSlug(
  tx: Prisma.TransactionClient,
  requestedSlug: string | undefined,
  viTitle: string,
): Promise<string> {
  if (requestedSlug) return requestedSlug;
  const base = slugifyVietnameseTitle(viTitle);
  const existing = await tx.shopPost.findMany({
    where: { OR: [{ slug: base }, { slug: { startsWith: `${base}-` } }] },
    select: { slug: true },
  });
  const taken = new Set(existing.map((row) => row.slug));
  if (!taken.has(base)) return base;
  for (let suffix = 2; ; suffix += 1) {
    const tail = `-${suffix}`;
    const candidate = `${base.slice(0, 200 - tail.length).replace(/-+$/, '')}${tail}`;
    if (!taken.has(candidate)) return candidate;
  }
}

export async function createPost(actor: User, input: z.infer<typeof schema.postCreateSchema>) {
  return catalogWrite(async (tx) => {
    await tx.$queryRaw`SELECT pg_advisory_xact_lock(5102026)::text`;
    if (input.voucherId) {
      const voucher = await tx.voucher.findUnique({ where: { id: input.voucherId } });
      if (!voucher) throw new AppError(404, 'VOUCHER_NOT_FOUND', 'Không tìm thấy mã ưu đãi.');
    }
    const { translations, slug: requestedSlug, ...scalar } = input;
    const viTitle = translations.find((t) => t.locale === 'vi')?.title ?? 'tin-tuc';
    const finalSlug = await allocateUniquePostSlug(tx, requestedSlug, viTitle);
    const publishedAt =
      scalar.status === 'PUBLISHED' && !scalar.publishedAt
        ? new Date()
        : (scalar.publishedAt ?? null);
    const created = await tx.shopPost.create({
      data: {
        ...scalar,
        slug: finalSlug,
        publishedAt,
        authorId: actor.id,
        translations: {
          create: translations.map((t) => ({
            locale: t.locale,
            title: t.title,
            excerpt: t.excerpt ?? null,
            bodyMarkdown: t.bodyMarkdown,
          })),
        },
      },
      include: adminPostInclude,
    });
    const view = adminPostView(created);
    await catalogAudit(tx, actor, 'POST_CREATE', 'ShopPost', created.id, undefined, view);
    return view;
  });
}

export async function updatePost(
  actor: User,
  id: string,
  input: z.infer<typeof schema.postPatchSchema>,
) {
  return catalogWrite(async (tx) => {
    await tx.$queryRaw`SELECT id FROM "ShopPost" WHERE id = ${id}::uuid FOR UPDATE`;
    const before = await tx.shopPost.findUnique({ where: { id }, include: adminPostInclude });
    if (!before) throw new AppError(404, 'POST_NOT_FOUND', 'Không tìm thấy bài viết.');
    if (before.status !== 'DRAFT' && input.slug !== undefined && input.slug !== before.slug) {
      throw new AppError(
        409,
        'POST_SLUG_LOCKED',
        'Không thể đổi đường dẫn (slug) sau khi bài viết đã xuất bản.',
      );
    }
    const nextStartsAt = input.startsAt === undefined ? before.startsAt : input.startsAt;
    const nextEndsAt = input.endsAt === undefined ? before.endsAt : input.endsAt;
    if (nextStartsAt && nextEndsAt && nextEndsAt <= nextStartsAt) {
      throw new AppError(400, 'VALIDATION_ERROR', 'Thời gian kết thúc phải sau thời gian bắt đầu.');
    }
    if (input.voucherId) {
      const voucher = await tx.voucher.findUnique({ where: { id: input.voucherId } });
      if (!voucher) throw new AppError(404, 'VOUCHER_NOT_FOUND', 'Không tìm thấy mã ưu đãi.');
    }
    const { translations, ...scalar } = input;
    const nextStatus = scalar.status ?? before.status;
    const nextPublishedAt =
      scalar.publishedAt !== undefined
        ? scalar.publishedAt
        : nextStatus === 'PUBLISHED' && !before.publishedAt
          ? new Date()
          : before.publishedAt;
    await tx.shopPost.update({
      where: { id },
      data: {
        ...scalar,
        publishedAt: nextPublishedAt,
      },
    });
    if (translations !== undefined) {
      const keepLocales = translations.map((t) => t.locale);
      await tx.shopPostTranslation.deleteMany({
        where: { postId: id, locale: { notIn: keepLocales } },
      });
      for (const t of translations) {
        await tx.shopPostTranslation.upsert({
          where: { postId_locale: { postId: id, locale: t.locale } },
          create: {
            postId: id,
            locale: t.locale,
            title: t.title,
            excerpt: t.excerpt ?? null,
            bodyMarkdown: t.bodyMarkdown,
          },
          update: {
            title: t.title,
            excerpt: t.excerpt ?? null,
            bodyMarkdown: t.bodyMarkdown,
          },
        });
      }
    }
    const after = await tx.shopPost.findUniqueOrThrow({ where: { id }, include: adminPostInclude });
    const afterView = adminPostView(after);
    await catalogAudit(tx, actor, 'POST_UPDATE', 'ShopPost', id, adminPostView(before), afterView);
    return afterView;
  });
}

export async function deletePost(actor: User, id: string) {
  return catalogWrite(async (tx) => {
    await tx.$queryRaw`SELECT id FROM "ShopPost" WHERE id = ${id}::uuid FOR UPDATE`;
    const before = await tx.shopPost.findUnique({ where: { id }, include: adminPostInclude });
    if (!before) throw new AppError(404, 'POST_NOT_FOUND', 'Không tìm thấy bài viết.');
    const linkedBanners = await tx.banner.findMany({
      where: { postId: id },
      select: { id: true, linkUrl: true },
    });
    if (linkedBanners.length) {
      await tx.banner.updateMany({
        where: { postId: id },
        data: { isActive: false, postId: null, linkUrl: null },
      });
    }
    await tx.shopPost.delete({ where: { id } });
    await catalogAudit(
      tx,
      actor,
      'POST_DELETE',
      'ShopPost',
      id,
      adminPostView(before),
      linkedBanners.length ? { deactivatedBannerIds: linkedBanners.map((b) => b.id) } : undefined,
    );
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
