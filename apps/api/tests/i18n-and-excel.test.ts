import { cleanupAuditLogs } from './helpers/audit-cleanup';
import { randomUUID } from 'node:crypto';
import request from 'supertest';
import jwt from 'jsonwebtoken';
import ExcelJS from 'exceljs';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createApp } from '../src/app';
import { prisma } from '../src/lib/prisma';
import { env } from '../src/config/env';

const app = createApp();
const suffix = randomUUID();
let productId: string;
let variantId: string;
let adminId: string;
let token: string;

describe('Catalog and Excel (TC-12)', () => {
  beforeAll(async () => {
    for (const [code, slug] of [
      ['TAROT', 'tarot'],
      ['ORACLE', 'oracle'],
      ['LENORMAND', 'lenormand'],
      ['ACCESSORY', 'phu-kien'],
      ['OTHER', 'khac'],
    ] as const)
      await prisma.category.upsert({ where: { code }, update: {}, create: { code, slug } });
    const category = await prisma.category.upsert({
      where: { code: 'TAROT' },
      update: {},
      create: { code: 'TAROT', slug: 'tarot' },
    });
    const product = await prisma.product.create({
      data: {
        categoryId: category.id,
        slug: `test-${suffix}`,
        titleVi: 'Bộ bài khu rừng',
        titleEn: 'Forest deck',
        isPublished: true,
        originCountry: 'VN',
        isOwnBrand: true,
        translations: {
          create: {
            locale: 'vi',
            title: 'Bộ bài khu rừng',
            storyMarkdown: 'Câu chuyện tiếng Việt',
          },
        },
        variants: {
          create: {
            sku: `SKU-${suffix}`,
            slug: 'standard',
            nameVi: 'Tiêu chuẩn',
            price: 850000,
            stockQuantity: 5,
          },
        },
      },
      include: { variants: true },
    });
    productId = product.id;
    variantId = product.variants[0]!.id;
    const admin = await prisma.user.create({
      data: { email: `catalog-${suffix}@example.com`, fullName: 'Catalog admin', role: 'ADMIN' },
    });
    adminId = admin.id;
    token = jwt.sign({ tokenVersion: admin.tokenVersion }, env.JWT_ACCESS_SECRET, {
      subject: admin.id,
      expiresIn: '1h',
    });
  });
  afterAll(async () => {
    await prisma.order.deleteMany({ where: { orderCode: `review-${suffix}` } });
    await prisma.combo.deleteMany({ where: { slug: `combo-${suffix}` } });
    await prisma.banner.deleteMany({ where: { title: `banner-${suffix}` } });
    await prisma.policyPage.deleteMany({ where: { slug: `policy-${suffix}` } });
    await prisma.voucher.deleteMany({ where: { code: `voucher-${suffix}` } });
    await prisma.tag.deleteMany({ where: { slug: `tag-${suffix}` } });
    await prisma.product.deleteMany({
      where: { OR: [{ slug: { startsWith: `admin-${suffix}` } }, { slug: `excel-${suffix}` }] },
    });
    await prisma.user.deleteMany({
      where: {
        email: { in: [`review-${suffix}@example.com`, `review-buyer-${suffix}@example.com`] },
      },
    });
    if (variantId) await prisma.inventoryLog.deleteMany({ where: { variantId } });
    if (adminId) await cleanupAuditLogs({ actorId: adminId });
    if (productId) await prisma.product.deleteMany({ where: { id: productId } });
    if (adminId) await prisma.user.deleteMany({ where: { id: adminId } });
  });

  it('TC-12: returns Vietnamese content when English translation is missing', async () => {
    const res = await request(app).get(`/api/v1/products/test-${suffix}?locale=en`);
    expect(res.status).toBe(200);
    expect(res.body.data.title).toBe('Bộ bài khu rừng');
    expect(res.body.data.storyMarkdown).toBe('Câu chuyện tiếng Việt');
    expect(res.body.data.contentLocale).toBe('vi');
    expect(res.body.data.variants[0].stockMode).toBe('IN_STOCK');
    const filtered = await request(app)
      .get('/api/v1/products')
      .query({ q: `SKU-${suffix}`, originCountry: 'VN', isOwnBrand: 'true', locale: 'en' });
    expect(filtered.status).toBe(200);
    expect(filtered.body.data.map((p: { id: string }) => p.id)).toContain(productId);
    const excluded = await request(app)
      .get('/api/v1/products')
      .query({ q: `SKU-${suffix}`, originCountry: 'US' });
    expect(excluded.body.data).toEqual([]);
    expect((await request(app).get('/api/v1/products?isOwnBrand=invalid')).status).toBe(400);
  });

  it('TC-12: validates negative XLSX stock in dryRun without writing stock or logs', async () => {
    const workbook = new ExcelJS.Workbook();
    const sheet = workbook.addWorksheet('Inventory');
    sheet.addRow(['sku', 'stockQuantity', 'price']);
    sheet.addRow([`SKU-${suffix}`, -5, 1000]);
    const before = await prisma.inventoryLog.count({ where: { variantId } });
    const res = await request(app)
      .post('/api/v1/admin/inventory/import-excel?dryRun=true')
      .set('Authorization', `Bearer ${token}`)
      .set('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet')
      .send(Buffer.from(await workbook.xlsx.writeBuffer()));
    expect(res.status).toBe(200);
    expect(res.body.data.errors).toEqual(
      expect.arrayContaining([expect.objectContaining({ row: 2, field: 'stockQuantity' })]),
    );
    expect(
      (await prisma.productVariant.findUniqueOrThrow({ where: { id: variantId } })).stockQuantity,
    ).toBe(5);
    expect(await prisma.inventoryLog.count({ where: { variantId } })).toBe(before);
  });

  it('commits valid CSV inventory with inventory and audit logs and exports CSV', async () => {
    const snapshot = await request(app)
      .post('/api/v1/admin/inventory/import-excel?dryRun=true')
      .set('Authorization', `Bearer ${token}`)
      .set('Content-Type', 'text/csv')
      .send(`sku,stockQuantity,price\r\nSKU-${suffix},7,900000\r\n`);
    const res = await request(app)
      .post(
        `/api/v1/admin/inventory/import-excel?dryRun=false&dryRunSnapshotHash=${snapshot.body.data.dryRunSnapshotHash}`,
      )
      .set('Authorization', `Bearer ${token}`)
      .set('Content-Type', 'text/csv')
      .send(`sku,stockQuantity,price\r\nSKU-${suffix},7,900000\r\n`);
    expect(res.status).toBe(200);
    expect(
      (await prisma.productVariant.findUniqueOrThrow({ where: { id: variantId } })).stockQuantity,
    ).toBe(7);
    expect(
      await prisma.inventoryLog.count({ where: { variantId, delta: 2, reason: 'EXCEL_SYNC' } }),
    ).toBe(1);
    expect(
      await prisma.auditLog.count({ where: { actorId: adminId, action: 'INVENTORY_IMPORT' } }),
    ).toBe(1);
    const exported = await request(app)
      .get('/api/v1/admin/inventory/export-excel?format=csv')
      .set('Authorization', `Bearer ${token}`);
    expect(exported.status).toBe(200);
    expect(exported.text).toContain(`SKU-${suffix}`);
  });

  it('manages product variants, translations, media and publication with validated fields', async () => {
    const category = await prisma.category.findUniqueOrThrow({ where: { code: 'TAROT' } });
    const created = await request(app)
      .post('/api/v1/admin/products')
      .set('Authorization', `Bearer ${token}`)
      .send({
        categoryId: category.id,
        slug: `admin-${suffix}`,
        titleVi: 'Bộ bài mới',
        titleEn: 'New deck',
        originCountry: 'JP',
        variants: [
          {
            sku: `NEW-${suffix}`,
            slug: 'standard',
            nameVi: 'Tiêu chuẩn',
            price: 600000,
            stockQuantity: 2,
          },
        ],
        translations: [{ locale: 'vi', title: 'Bộ bài mới', storyMarkdown: 'Nội dung' }],
      });
    expect(created.status).toBe(201);
    const id = created.body.data.id;
    expect(
      (
        await request(app)
          .put(`/api/v1/admin/products/${id}/translations/en`)
          .set('Authorization', `Bearer ${token}`)
          .send({ title: 'English Deck', storyMarkdown: 'Story' })
      ).status,
    ).toBe(200);
    expect(
      (
        await request(app)
          .patch(`/api/v1/admin/products/${id}`)
          .set('Authorization', `Bearer ${token}`)
          .send({ isPublished: true })
      ).status,
    ).toBe(400);
    expect(
      (
        await request(app)
          .put(`/api/v1/admin/products/${id}/media`)
          .set('Authorization', `Bearer ${token}`)
          .send({
            media: [1, 2, 3].map((n) => ({
              mediaType: 'IMAGE',
              publicId: `whispering/products/${id}/${n}`,
              url: `https://res.cloudinary.com/demo/image/upload/${n}.webp`,
              role: n === 1 ? 'COVER' : 'GALLERY',
            })),
          })
      ).status,
    ).toBe(200);
    expect(
      (
        await request(app)
          .patch(`/api/v1/admin/products/${id}`)
          .set('Authorization', `Bearer ${token}`)
          .send({ isPublished: true })
      ).status,
    ).toBe(200);
    const detail = await request(app).get(`/api/v1/products/admin-${suffix}?locale=en`);
    expect(detail.status).toBe(200);
    expect(detail.body.data.title).toBe('English Deck');
    expect(detail.body.data.contentLocale).toBe('en');
    const variant = created.body.data.variants[0];
    expect(
      (
        await request(app)
          .patch(`/api/v1/admin/products/${id}/variants/${variant.id}`)
          .set('Authorization', `Bearer ${token}`)
          .send({ allowOrder: true })
      ).status,
    ).toBe(400);
    expect(
      (
        await request(app)
          .patch(`/api/v1/admin/products/${id}/variants/${variant.id}`)
          .set('Authorization', `Bearer ${token}`)
          .send({ allowOrder: true, etaText: '10–14 ngày' })
      ).status,
    ).toBe(200);
    expect((await request(app).get('/api/v1/products?minPrice=900000&maxPrice=1000')).status).toBe(
      400,
    );
    const result = await request(app)
      .get('/api/v1/products')
      .query({
        originCountry: 'JP',
        q: `NEW-${suffix}`,
        minPrice: 500000,
        maxPrice: 700000,
        stockMode: 'IN_STOCK',
        sort: 'price_asc',
      });
    expect(result.body.data.map((p: { id: string }) => p.id)).toContain(id);
    expect(
      (
        await request(app)
          .delete(`/api/v1/admin/products/${id}/translations/en`)
          .set('Authorization', `Bearer ${token}`)
      ).status,
    ).toBe(200);
    expect(
      (await request(app).get(`/api/v1/products/admin-${suffix}?locale=en`)).body.data
        .contentLocale,
    ).toBe('vi');
  });

  it('manages banners, policies, tags and vouchers and rejects free-ship/invalid discount fields', async () => {
    const headers = { Authorization: `Bearer ${token}` };
    const banner = await request(app)
      .post('/api/v1/admin/banners')
      .set(headers)
      .send({
        title: `banner-${suffix}`,
        imageUrl: 'https://res.cloudinary.com/demo/image/upload/banner.webp',
        linkUrl: '/san-pham',
      });
    expect(banner.status).toBe(201);
    expect(
      (
        await request(app)
          .patch(`/api/v1/admin/banners/${banner.body.data.id}`)
          .set(headers)
          .send({ isActive: false })
      ).status,
    ).toBe(200);
    expect(
      (
        await request(app)
          .put(`/api/v1/admin/policies/policy-${suffix}`)
          .set(headers)
          .send({
            translations: [
              { locale: 'vi', title: 'Chính sách', bodyMarkdown: 'Chờ chủ shop cập nhật.' },
            ],
          })
      ).status,
    ).toBe(200);
    expect(
      (await request(app).get(`/api/v1/policies/policy-${suffix}?locale=en`)).body.data.title,
    ).toBe('Chính sách');
    const tag = await request(app)
      .post('/api/v1/admin/tags')
      .set(headers)
      .send({ slug: `tag-${suffix}`, nameVi: 'Thiên nhiên' });
    expect(tag.status).toBe(201);
    expect(
      (
        await request(app)
          .put(`/api/v1/admin/products/${productId}/tags`)
          .set(headers)
          .send({ tagIds: [tag.body.data.id] })
      ).status,
    ).toBe(200);
    const filtered = await request(app)
      .get('/api/v1/products')
      .query({ tags: `tag-${suffix}` });
    expect(filtered.body.data.map((p: { id: string }) => p.id)).toContain(productId);
    const voucher = {
      code: `voucher-${suffix}`,
      discountType: 'PERCENT',
      discountValue: 10,
      maxDiscount: 50000,
      startAt: new Date(Date.now() - 86400000).toISOString(),
      endAt: new Date(Date.now() + 86400000).toISOString(),
    };
    expect(
      (await request(app).post('/api/v1/admin/vouchers').set(headers).send(voucher)).status,
    ).toBe(201);
    expect(
      (
        await request(app)
          .post('/api/v1/admin/vouchers')
          .set(headers)
          .send({ ...voucher, code: `bad-${suffix}`, discountType: 'FREE_SHIP' })
      ).status,
    ).toBe(400);
    expect(
      (
        await request(app)
          .post('/api/v1/admin/vouchers')
          .set(headers)
          .send({ ...voucher, code: `bad-${suffix}`, discountValue: 101 })
      ).status,
    ).toBe(400);
    expect((await request(app).get('/api/v1/store/config')).body.data.categories).toHaveLength(5);
    const history = await request(app).get('/api/v1/admin/audit-logs').set(headers);
    expect(history.status).toBe(200);
    expect(history.body.meta.total).toBeGreaterThan(0);
  });

  it('allows Admin to configure birthday amounts and windows without inventing a default offer', async () => {
    const headers = { Authorization: `Bearer ${token}` };
    const original = await request(app).get('/api/v1/admin/settings').set(headers);
    expect(original.status).toBe(200);
    const offer = {
      discountType: 'PERCENT',
      discountValue: 12,
      maxDiscount: 150000,
      minOrderValue: 300000,
      daysBefore: 0,
      daysAfter: 2,
    };
    try {
      const saved = await request(app).put('/api/v1/admin/settings').set(headers).send({
        birthdayUserOffer: offer,
        birthdayShopOffer: null,
        reservationMinutes: 15,
        maxOrderDiscountPercent: 90,
      });
      expect(saved.status).toBe(200);
      expect(saved.body.data.birthdayUserOffer).toEqual(offer);
      expect(saved.body.data.birthdayShopOffer).toBeNull();
      expect(saved.body.data.maxOrderDiscountPercent).toBe(90);
      expect(
        (
          await request(app)
            .put('/api/v1/admin/settings')
            .set(headers)
            .send({ reservationMinutes: 21 })
        ).status,
      ).toBe(400);
      expect(
        (
          await request(app)
            .put('/api/v1/admin/settings')
            .set(headers)
            .send({ birthdayUserOffer: { ...offer, discountValue: 101 } })
        ).status,
      ).toBe(400);
      expect(
        (
          await request(app)
            .put('/api/v1/admin/settings')
            .set(headers)
            .send({ maxOrderDiscountPercent: 100 })
        ).status,
      ).toBe(400);
    } finally {
      await request(app).put('/api/v1/admin/settings').set(headers).send({
        birthdayUserOffer: original.body.data.birthdayUserOffer,
        birthdayShopOffer: original.body.data.birthdayShopOffer,
        reservationMinutes: original.body.data.reservationMinutes,
        maxOrderDiscountPercent: original.body.data.maxOrderDiscountPercent,
      });
    }
  });

  it('rejects an invalid CSV batch atomically and creates a new product/SKU from a valid batch', async () => {
    const headers = { Authorization: `Bearer ${token}`, 'Content-Type': 'text/csv' };
    const before = await prisma.productVariant.findUniqueOrThrow({ where: { id: variantId } });
    const bad = await request(app)
      .post('/api/v1/admin/inventory/import-excel?dryRun=false')
      .set(headers)
      .send(`sku,stockQuantity,price\r\nSKU-${suffix},99,1\r\nMISSING-${suffix},-1,1\r\n`);
    expect(bad.status).toBe(400);
    expect(
      (await prisma.productVariant.findUniqueOrThrow({ where: { id: variantId } })).stockQuantity,
    ).toBe(before.stockQuantity);
    const snapshot = await request(app)
      .post('/api/v1/admin/inventory/import-excel?dryRun=true')
      .set(headers)
      .send(
        `sku,stockQuantity,price,productSlug,titleVi,titleEn,categoryCode,variantSlug,nameVi\r\nEXCEL-${suffix},3,500000,excel-${suffix},Bài mới,New deck,TAROT,standard,Tiêu chuẩn\r\n`,
      );
    const created = await request(app)
      .post(
        `/api/v1/admin/inventory/import-excel?dryRun=false&dryRunSnapshotHash=${snapshot.body.data.dryRunSnapshotHash}`,
      )
      .set(headers)
      .send(
        `sku,stockQuantity,price,productSlug,titleVi,titleEn,categoryCode,variantSlug,nameVi\r\nEXCEL-${suffix},3,500000,excel-${suffix},Bài mới,New deck,TAROT,standard,Tiêu chuẩn\r\n`,
      );
    expect(created.status).toBe(200);
    expect(
      (await prisma.productVariant.findUniqueOrThrow({ where: { sku: `EXCEL-${suffix}` } }))
        .stockQuantity,
    ).toBe(3);
    const malformed = await request(app)
      .post('/api/v1/admin/inventory/import-excel?dryRun=true')
      .set('Authorization', `Bearer ${token}`)
      .set('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet')
      .send(Buffer.from('not a zip'));
    expect(malformed.status).toBe(400);
    const adjusted = await request(app)
      .post('/api/v1/admin/inventory/adjust')
      .set('Authorization', `Bearer ${token}`)
      .send({ variantId, delta: -100, reason: 'Kiểm kê' });
    expect(adjusted.status).toBe(409);
  });
  it('preserves numeric SKUs and leading zeroes when importing CSV', async () => {
    const sku = `00123${Date.now()}`;
    await prisma.productVariant.create({
      data: { productId, sku, slug: 'numeric', nameVi: 'Mã số', price: 500000, stockQuantity: 2 },
    });
    const result = await request(app)
      .post('/api/v1/admin/inventory/import-excel?dryRun=true')
      .set('Authorization', `Bearer ${token}`)
      .set('Content-Type', 'text/csv')
      .send(`sku,stockQuantity,price\r\n${sku},3,600000\r\n`);
    expect(result.status).toBe(200);
    expect(result.body.data.errors).toEqual([]);
    expect(result.body.data.changes[0].sku).toBe(sku);
    expect(result.body.data.changes[0].beforeStock).toBe(2);
    const exported = await request(app)
      .get('/api/v1/admin/inventory/export-excel?format=csv')
      .set('Authorization', `Bearer ${token}`);
    expect(exported.text).toContain(sku);
  });
  it('blocks nonbuyer reviews, moderates buyer reviews and preserves products referenced by completed orders', async () => {
    const member = await prisma.user.create({
      data: { email: `review-${suffix}@example.com`, fullName: 'Khách đánh giá', role: 'MEMBER' },
    });
    const memberToken = jwt.sign({ tokenVersion: 0 }, env.JWT_ACCESS_SECRET, {
      subject: member.id,
    });
    const unverified = await request(app)
      .post(`/api/v1/products/${productId}/reviews`)
      .set('Authorization', `Bearer ${memberToken}`)
      .send({ rating: 4, comment: 'Đánh giá cần kiểm duyệt' });
    expect(unverified.status).toBe(403);
    expect(unverified.body.error.code).toBe('REVIEW_PURCHASE_REQUIRED');
    expect(await prisma.review.count({ where: { userId: member.id, productId } })).toBe(0);
    // Distinct reviewer: the DB now allows only one review per user/product.
    const buyer = await prisma.user.create({
      data: {
        email: `review-buyer-${suffix}@example.com`,
        fullName: 'Verified buyer',
        role: 'MEMBER',
      },
    });
    const buyerToken = jwt.sign({ tokenVersion: 0 }, env.JWT_ACCESS_SECRET, { subject: buyer.id });
    await prisma.order.create({
      data: {
        orderCode: `review-${suffix}`,
        userId: buyer.id,
        customerName: 'Khách',
        customerPhone: '0909123456',
        province: 'HCM',
        district: '1',
        ward: '1',
        street: '1',
        shippingMethod: 'SPX_STANDARD',
        subtotal: 850000,
        finalAmount: 850000,
        expiresAt: new Date(),
        status: 'COMPLETED',
        paymentStatus: 'PAID',
        completedAt: new Date(),
        items: {
          create: {
            variantId,
            productTitle: 'Bộ bài',
            variantName: 'Tiêu chuẩn',
            unitPrice: 850000,
            quantity: 1,
            stockModeAtBuy: 'IN_STOCK',
          },
        },
      },
    });
    const verified = await request(app)
      .post(`/api/v1/products/${productId}/reviews`)
      .set('Authorization', `Bearer ${buyerToken}`)
      .send({ rating: 5, comment: 'Đã mua' });
    expect(verified.status).toBe(201);
    expect(verified.body.data.isVerified).toBe(true);
    const detail = await request(app).get(`/api/v1/products/test-${suffix}`);
    expect(detail.body.data.ratingAvg).toBe(5);
    const moderated = await request(app)
      .patch(`/api/v1/admin/reviews/${verified.body.data.id}`)
      .set('Authorization', `Bearer ${token}`)
      .send({ isVisible: false });
    expect(moderated.status).toBe(200);
    expect((await request(app).get(`/api/v1/products/test-${suffix}`)).body.data.ratingCount).toBe(
      0,
    );
    expect(detail.body.data.reviews[0].userId).toBeUndefined();
    expect(
      (
        await request(app)
          .delete(`/api/v1/admin/products/${productId}`)
          .set('Authorization', `Bearer ${token}`)
      ).status,
    ).toBe(409);
    expect(
      (
        await request(app)
          .delete(`/api/v1/admin/products/${productId}/variants/${variantId}`)
          .set('Authorization', `Bearer ${token}`)
      ).status,
    ).toBe(409);
  });
  it('reports duplicate variant slugs in dry-run and rejects the entire invalid commit', async () => {
    const headers = { Authorization: `Bearer ${token}`, 'Content-Type': 'text/csv' };
    const csv = `sku,stockQuantity,price,productId,variantSlug,nameVi\r\nCOLLISION-${suffix},1,500000,${productId},standard,Trùng phiên bản\r\n`;
    const preview = await request(app)
      .post('/api/v1/admin/inventory/import-excel?dryRun=true')
      .set(headers)
      .send(csv);
    expect(preview.status).toBe(200);
    expect(preview.body.data.errors).toEqual(
      expect.arrayContaining([expect.objectContaining({ row: 2, field: 'variantSlug' })]),
    );
    expect(
      (
        await request(app)
          .post('/api/v1/admin/inventory/import-excel?dryRun=false')
          .set(headers)
          .send(csv)
      ).status,
    ).toBe(400);
    expect(await prisma.productVariant.count({ where: { sku: `COLLISION-${suffix}` } })).toBe(0);
    const batch = `sku,stockQuantity,price,productSlug,titleVi,titleEn,categoryCode,variantSlug,nameVi\r\nONE-${suffix},1,500000,admin-${suffix}-new,Nhập hàng,Import,TAROT,standard,Một\r\nTWO-${suffix},1,500000,admin-${suffix}-new,Nhập hàng,Import,TAROT,standard,Hai\r\n`;
    const batchPreview = await request(app)
      .post('/api/v1/admin/inventory/import-excel?dryRun=true')
      .set(headers)
      .send(batch);
    expect(batchPreview.body.data.errors).toEqual(
      expect.arrayContaining([expect.objectContaining({ row: 3, field: 'variantSlug' })]),
    );
  });
  it('rejects foreign variant media during product creation before writing a product', async () => {
    const category = await prisma.category.findUniqueOrThrow({ where: { code: 'TAROT' } });
    const result = await request(app)
      .post('/api/v1/admin/products')
      .set('Authorization', `Bearer ${token}`)
      .send({
        categoryId: category.id,
        slug: `admin-${suffix}-invalid-media`,
        titleVi: 'Sai media',
        titleEn: 'Invalid media',
        media: [
          {
            mediaType: 'IMAGE',
            url: 'https://res.cloudinary.com/demo/image/upload/a.webp',
            publicId: 'whispering/products/a',
            variantId,
          },
        ],
      });
    expect(result.status).toBe(400);
    expect(await prisma.product.count({ where: { slug: `admin-${suffix}-invalid-media` } })).toBe(
      0,
    );
  });
});
