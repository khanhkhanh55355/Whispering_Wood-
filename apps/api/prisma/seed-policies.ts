import { PrismaClient, Locale } from '@prisma/client';
import { DEFAULT_POLICIES } from './policies.seed';

const prisma = new PrismaClient();

/**
 * Chỉ upsert PolicyPage & PolicyTranslation (4 ngôn ngữ vi/en/zh/ko).
 * An toàn chạy trên Staging / Production (KHÔNG tạo user mẫu DEV hay sản phẩm mẫu).
 */
async function main() {
  for (const p of DEFAULT_POLICIES) {
    const page = await prisma.policyPage.upsert({
      where: { slug: p.slug },
      update: {},
      create: { slug: p.slug },
    });
    for (const locale of [Locale.vi, Locale.en, Locale.zh, Locale.ko]) {
      const tr = p.translations[locale];
      await prisma.policyTranslation.upsert({
        where: { policyPageId_locale: { policyPageId: page.id, locale } },
        update: { title: tr.title, bodyMarkdown: tr.bodyMarkdown },
        create: {
          policyPageId: page.id,
          locale,
          title: tr.title,
          bodyMarkdown: tr.bodyMarkdown,
        },
      });
    }
  }
  console.log(`Synced ${DEFAULT_POLICIES.length} policy pages (4 locales each) successfully!`);
}

main()
  .catch((e) => {
    console.error('Policy seed failed:', e);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
