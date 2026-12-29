import { PrismaClient, CategoryCode, OriginCountry, TarotSystem, SkillLevel, GuidebookType, Role, Locale } from '@prisma/client';
import bcrypt from 'bcryptjs';
import { canonicalEmail } from '../src/lib/canonical';
import { DEFAULT_POLICIES } from './policies.seed';

const prisma = new PrismaClient();

async function main() {
  await prisma.studio.upsert({where: {slug: 'other'}, create: {slug: 'other', name: 'Studio khác', sortOrder: 9999, isActive: true}, update: {name: 'Studio khác', sortOrder: 9999, isActive: true}});
  const fogAlleyStudio = await prisma.studio.upsert({
    where: { name: 'Fog Alley Studio' },
    create: { slug: 'fog-alley-studio', name: 'Fog Alley Studio', sortOrder: 10, isActive: true },
    update: { isActive: true },
  });
  const whisperingStudio = await prisma.studio.upsert({
    where: { name: 'Whispering Woods Studio' },
    create: { slug: 'whispering-woods-studio', name: 'Whispering Woods Studio', sortOrder: 20, isActive: true },
    update: { isActive: true },
  });
  // 1. StoreSetting (singleton)
  await prisma.storeSetting.upsert({
    where: { id: 'default' },
    update: {},
    create: {
      id: 'default',
      reservationMinutes: 10,
      isMaintenanceMode: false,
      maintenanceMessage: 'Cửa hàng đang tạm nghỉ kiểm kê. Chúng tôi sẽ mở lại sớm nhất!',
      shopBirthdayMonth: 12,
      shopBirthdayDay: 29,
      messengerPageUrl: 'https://m.me/whisperingwoods.tarot',
    },
  });

  // 2. 5 Danh mục cố định (FR-001)
  const categories = [
    { code: CategoryCode.TAROT, slug: 'tarot', sortOrder: 1 },
    { code: CategoryCode.ORACLE, slug: 'oracle', sortOrder: 2 },
    { code: CategoryCode.LENORMAND, slug: 'lenormand', sortOrder: 3 },
    { code: CategoryCode.ACCESSORY, slug: 'phu-kien', sortOrder: 4 },
    { code: CategoryCode.OTHER, slug: 'khac', sortOrder: 5 },
  ];

  const categoryMap: Record<CategoryCode, string> = {} as Record<CategoryCode, string>;
  for (const cat of categories) {
    const record = await prisma.category.upsert({
      where: { code: cat.code },
      update: { slug: cat.slug, sortOrder: cat.sortOrder },
      create: cat,
    });
    categoryMap[cat.code] = record.id;
  }

  // 3. Tài khoản mẫu DEV (ADMIN, STAFF, MEMBER) — theo rule BR-014
  const adminPass = await bcrypt.hash('Admin@123456', 12);
  const staffPass = await bcrypt.hash('Staff@123456', 12);
  const memberPass = await bcrypt.hash('Member@123456', 12);

  await prisma.user.upsert({
    where: { email: 'admin@whisperingwoods.vn' },
    update: { canonicalEmail: canonicalEmail('admin@whisperingwoods.vn') },
    create: {
      email: 'admin@whisperingwoods.vn',
      canonicalEmail: canonicalEmail('admin@whisperingwoods.vn'),
      passwordHash: adminPass,
      fullName: 'Chủ Shop Whispering',
      phone: '0901000001',
      role: Role.ADMIN,
      emailVerifiedAt: new Date(),
      mustChangePassword: false,
    },
  });

  await prisma.user.upsert({
    where: { email: 'staff@whisperingwoods.vn' },
    update: { canonicalEmail: canonicalEmail('staff@whisperingwoods.vn') },
    create: {
      email: 'staff@whisperingwoods.vn',
      canonicalEmail: canonicalEmail('staff@whisperingwoods.vn'),
      passwordHash: staffPass,
      fullName: 'Nhân viên CSKH & Kho',
      phone: '0901000002',
      role: Role.STAFF,
      emailVerifiedAt: new Date(),
      mustChangePassword: true,
    },
  });

  await prisma.user.upsert({
    where: { email: 'member@whisperingwoods.vn' },
    update: { canonicalEmail: canonicalEmail('member@whisperingwoods.vn') },
    create: {
      email: 'member@whisperingwoods.vn',
      canonicalEmail: canonicalEmail('member@whisperingwoods.vn'),
      passwordHash: memberPass,
      fullName: 'Khách Thành Viên Mẫu',
      phone: '0909123456',
      role: Role.MEMBER,
      emailVerifiedAt: new Date(),
      availablePoints: 500,
      lifetimePoints: 500,
    },
  });

  // 4. Bộ 09 chính sách chuẩn Bộ Công Thương (+ disclaimer tương thích ngược), đủ 4 ngôn ngữ vi / en / zh / ko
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
        create: { policyPageId: page.id, locale, title: tr.title, bodyMarkdown: tr.bodyMarkdown },
      });
    }
  }

  // 5. Bộ bài Tarot mẫu (2 bộ đa nguồn gốc & biến thể)
  const luminous = await prisma.product.upsert({
    where: { slug: 'luminous-realms-tarot' },
    update: { studioId: fogAlleyStudio.id, publisher: fogAlleyStudio.name },
    create: {
      categoryId: categoryMap[CategoryCode.TAROT],
      slug: 'luminous-realms-tarot',
      titleEn: 'Luminous Realms Tarot',
      titleVi: 'Luminous Realms Tarot : Miền Ánh Sáng',
      originCountry: OriginCountry.CN,
      isOwnBrand: false,
      tarotSystem: TarotSystem.RWS,
      skillLevel: SkillLevel.BEGINNER,
      studioId: fogAlleyStudio.id,
      publisher: fogAlleyStudio.name,
      author: 'Linnea Thorne',
      illustrator: 'Linnea Thorne',
      isPublished: true,
    },
  });

  await prisma.productTranslation.upsert({
    where: { productId_locale: { productId: luminous.id, locale: Locale.vi } },
    update: {},
    create: {
      productId: luminous.id,
      locale: Locale.vi,
      title: 'Luminous Realms Tarot : Miền Ánh Sáng',
      shortSummary: 'Bộ bài Tarot theo chuẩn RWS mang sắc thái ánh trăng dịu nhẹ, phù hợp cả người mới và reader chuyên nghiệp.',
      storyMarkdown: 'Lấy cảm hứng từ những khu rừng tĩnh lặng dưới ánh trăng, từng lá bài mở ra hành trình tự soi chiếu nhẹ nhàng.',
    },
  });

  await prisma.productVariant.upsert({
    where: { sku: 'WW-LUM-STD' },
    update: {},
    create: {
      productId: luminous.id,
      sku: 'WW-LUM-STD',
      slug: 'standard',
      nameVi: 'Bản Tiêu chuẩn (Standard)',
      nameEn: 'Standard Edition',
      price: 968000,
      salePrice: 773000,
      saleStartAt: new Date(Date.now() - 3600 * 1000),
      saleEndAt: new Date(Date.now() + 7 * 24 * 3600 * 1000),
      stockQuantity: 4,
      lowStockThreshold: 2,
      allowOrder: true,
      etaText: '10–14 ngày',
      cardCount: 78,
      cardSizeMm: '70×120 mm',
      paperGsm: '350gsm',
      cardFinish: 'Cán mờ lì',
      edgeFinish: 'Cạnh trơn',
      boxType: 'Hộp nắp gài',
      guidebookType: GuidebookType.QR_PDF,
      guidebookLang: 'Tiếng Anh / Bản dịch Việt',
      sortOrder: 1,
    },
  });

  await prisma.productVariant.upsert({
    where: { sku: 'WW-LUM-COL' },
    update: {},
    create: {
      productId: luminous.id,
      sku: 'WW-LUM-COL',
      slug: 'collector',
      nameVi: 'Bản Sưu tầm (Collector)',
      nameEn: "Collector's Edition",
      price: 980000,
      stockQuantity: 0,
      lowStockThreshold: 2,
      allowOrder: true,
      etaText: '10–14 ngày',
      etaDate: new Date(Date.now() + 14 * 24 * 3600 * 1000),
      isLimited: true,
      cardCount: 80,
      cardSizeMm: '70×120 mm',
      paperGsm: '400gsm',
      cardFinish: 'Ép kim vàng',
      edgeFinish: 'Mạ cạnh vàng',
      boxType: 'Hộp âm dương',
      guidebookType: GuidebookType.PRINTED,
      guidebookLang: 'Song ngữ Việt–Anh',
      sortOrder: 2,
    },
  });

  const whisperingDeck = await prisma.product.upsert({
    where: { slug: 'whispering-forest-tarot' },
    update: { studioId: whisperingStudio.id, publisher: whisperingStudio.name },
    create: {
      categoryId: categoryMap[CategoryCode.TAROT],
      slug: 'whispering-forest-tarot',
      titleEn: 'Whispering Forest Tarot',
      titleVi: 'Whispering Forest Tarot : Khu Rừng Thì Thầm',
      originCountry: OriginCountry.VN,
      isOwnBrand: true,
      tarotSystem: TarotSystem.RWS,
      skillLevel: SkillLevel.BEGINNER,
      studioId: whisperingStudio.id,
      publisher: whisperingStudio.name,
      author: 'Whispering Woods',
      illustrator: 'Whispering Woods',
      isPublished: true,
    },
  });

  await prisma.productTranslation.upsert({
    where: { productId_locale: { productId: whisperingDeck.id, locale: Locale.vi } },
    update: {},
    create: {
      productId: whisperingDeck.id,
      locale: Locale.vi,
      title: 'Whispering Forest Tarot : Khu Rừng Thì Thầm',
      shortSummary: 'Ấn bản độc quyền từ Whispering Woods với cảm hứng khu rừng đêm tĩnh lặng và chi tiết mạ bạc dịu.',
      storyMarkdown: 'Mỗi lá bài khắc họa thanh âm dịu nhẹ của khu rừng đêm, đồng hành cùng hành trình tự vấn.',
    },
  });

  for (const prod of [luminous, whisperingDeck]) {
    const existingMedia = await prisma.productMedia.count({ where: { productId: prod.id } });
    if (existingMedia === 0) {
      await prisma.productMedia.createMany({
        data: [
          { productId: prod.id, mediaType: 'IMAGE', role: 'COVER', url: '/assets/placeholders/deck-placeholder.png', publicId: `seed/${prod.slug}/cover`, sortOrder: 1 },
          { productId: prod.id, mediaType: 'IMAGE', role: 'SAMPLE_CARD', url: '/assets/placeholders/deck-placeholder.png', publicId: `seed/${prod.slug}/sample`, sortOrder: 2 },
          { productId: prod.id, mediaType: 'IMAGE', role: 'GALLERY', url: '/assets/placeholders/deck-placeholder.png', publicId: `seed/${prod.slug}/gallery`, sortOrder: 3 },
        ],
      });
    }
  }

  await prisma.productVariant.upsert({
    where: { sku: 'WW-FOR-STD' },
    update: {},
    create: {
      productId: whisperingDeck.id,
      sku: 'WW-FOR-STD',
      slug: 'standard',
      nameVi: 'Bản Độc quyền Whispering',
      nameEn: 'Signature Edition',
      price: 640000,
      stockQuantity: 8,
      lowStockThreshold: 3,
      allowOrder: false,
      cardCount: 78,
      cardSizeMm: '70×120 mm',
      paperGsm: '350gsm',
      cardFinish: 'Cán mờ lụa',
      edgeFinish: 'Mạ bạc dịu',
      boxType: 'Hộp nam châm',
      guidebookType: GuidebookType.PRINTED,
      guidebookLang: 'Tiếng Việt',
      sortOrder: 1,
    },
  });

  console.log('Seed completed successfully!');
}

main()
  .catch((e) => {
    console.error(e);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
