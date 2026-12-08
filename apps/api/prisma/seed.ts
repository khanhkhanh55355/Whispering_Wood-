import { PrismaClient, CategoryCode, OriginCountry, TarotSystem, SkillLevel, GuidebookType, Role, Locale } from '@prisma/client';
import bcrypt from 'bcryptjs';

const prisma = new PrismaClient();

async function main() {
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
      b2bHotline: '0900 000 000',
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
    update: {},
    create: {
      email: 'admin@whisperingwoods.vn',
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
    update: {},
    create: {
      email: 'staff@whisperingwoods.vn',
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
    update: {},
    create: {
      email: 'member@whisperingwoods.vn',
      passwordHash: memberPass,
      fullName: 'Khách Thành Viên Mẫu',
      phone: '0909123456',
      role: Role.MEMBER,
      emailVerifiedAt: new Date(),
      availablePoints: 500,
      lifetimePoints: 500,
    },
  });

  // 4. Chính sách động (bao gồm OQ-001 placeholder)
  const policies = [
    {
      slug: 'purchase-policy',
      viTitle: 'Chính sách mua hàng & Thanh toán',
      viBody: 'Whispering Woods áp dụng thanh toán trực tuyến qua SEPay VietQR (không hỗ trợ COD). Đơn hàng từ 2 bộ trở lên được tự động miễn phí vận chuyển SPX tiêu chuẩn.',
      enTitle: 'Purchase & Payment Policy',
      enBody: 'Whispering Woods accepts SEPay VietQR bank transfer only (no COD). Orders of 2 or more decks qualify automatically for standard SPX free shipping.',
    },
    {
      slug: 'return-policy',
      viTitle: 'Chính sách bảo hành & Đổi trả (Đang cập nhật — OQ-001)',
      viBody: 'Nội dung chính sách đổi trả & hoàn tiền chi tiết đang được Chủ shop cập nhật qua Admin Policy Editor.',
      enTitle: 'Warranty & Return Policy',
      enBody: 'Detailed return and refund terms are maintained by the store administrator.',
    },
    {
      slug: 'privacy-policy',
      viTitle: 'Chính sách bảo mật thông tin',
      viBody: 'Chúng tôi chỉ thu thập thông tin tối thiểu cần thiết để giao hàng, đối soát thanh toán và hỗ trợ khách hàng.',
      enTitle: 'Privacy Policy',
      enBody: 'We collect only the minimum personal information necessary for delivery, payment reconciliation, and customer support.',
    },
    {
      slug: 'disclaimer',
      viTitle: 'Tuyên bố giới hạn nội dung Tarot',
      viBody: 'Mọi mô tả, hướng dẫn về bài Tarot mang tính chất tham khảo nghệ thuật và giải trí, không thay thế tư vấn y tế, pháp lý hoặc tài chính.',
      enTitle: 'Tarot Content Disclaimer',
      enBody: 'All Tarot descriptions and guides are for artistic and entertainment reference only and do not replace medical, legal, or financial advice.',
    },
  ];

  for (const p of policies) {
    const page = await prisma.policyPage.upsert({
      where: { slug: p.slug },
      update: {},
      create: { slug: p.slug },
    });
    await prisma.policyTranslation.upsert({
      where: { policyPageId_locale: { policyPageId: page.id, locale: Locale.vi } },
      update: { title: p.viTitle, bodyMarkdown: p.viBody },
      create: { policyPageId: page.id, locale: Locale.vi, title: p.viTitle, bodyMarkdown: p.viBody },
    });
    await prisma.policyTranslation.upsert({
      where: { policyPageId_locale: { policyPageId: page.id, locale: Locale.en } },
      update: { title: p.enTitle, bodyMarkdown: p.enBody },
      create: { policyPageId: page.id, locale: Locale.en, title: p.enTitle, bodyMarkdown: p.enBody },
    });
  }

  // 5. Bộ bài Tarot mẫu (3 bộ đa nguồn gốc & biến thể)
  const luminous = await prisma.product.upsert({
    where: { slug: 'luminous-realms-tarot' },
    update: {},
    create: {
      categoryId: categoryMap[CategoryCode.TAROT],
      slug: 'luminous-realms-tarot',
      titleEn: 'Luminous Realms Tarot',
      titleVi: 'Luminous Realms Tarot : Miền Ánh Sáng',
      originCountry: OriginCountry.CN,
      isOwnBrand: false,
      tarotSystem: TarotSystem.RWS,
      skillLevel: SkillLevel.BEGINNER,
      publisher: 'Fog Alley Studio',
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
    update: {},
    create: {
      categoryId: categoryMap[CategoryCode.TAROT],
      slug: 'whispering-forest-tarot',
      titleEn: 'Whispering Forest Tarot',
      titleVi: 'Whispering Forest Tarot : Khu Rừng Thì Thầm',
      originCountry: OriginCountry.VN,
      isOwnBrand: true,
      tarotSystem: TarotSystem.RWS,
      skillLevel: SkillLevel.BEGINNER,
      publisher: 'Whispering Woods Studio',
      author: 'Whispering Woods',
      illustrator: 'Whispering Woods',
      isPublished: true,
    },
  });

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
