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
