import { cleanupAuditLogs } from './helpers/audit-cleanup';
import { drainBackInStockQueue } from '../src/services/catalog.service';
import { randomUUID } from 'node:crypto';
import request from 'supertest';
import jwt from 'jsonwebtoken';
import { beforeAll, afterAll, describe, it, expect } from 'vitest';
import { createApp } from '../src/app';
import { prisma } from '../src/lib/prisma';
import { env } from '../src/config/env';

const app = createApp();
const suffix = randomUUID().slice(0, 8);
const auth = (id: string) => ({
  Authorization: `Bearer ${jwt.sign({ sub: id, tokenVersion: 0 }, env.JWT_ACCESS_SECRET)}`,
});

const createdUserIds: string[] = [];
const createdProductIds: string[] = [];
const createdComboIds: string[] = [];
const createdOrderIds: string[] = [];
const createdVoucherIds: string[] = [];
const createdConversationIds: string[] = [];

let adminId = '';
let staffId = '';
let memberId = '';
let categoryId = '';
let saleGildedProductId = '';
let saleGildedSlug = '';
let outOfStockVariantId = '';
let inStockVariantId = '';
let relatedProductId = '';

beforeAll(async () => {
  const [admin, staff, member] = await Promise.all([
    prisma.user.create({
      data: { email: `upg-admin-${suffix}@example.test`, fullName: 'Admin Upg', role: 'ADMIN' },
    }),
    prisma.user.create({
      data: { email: `upg-staff-${suffix}@example.test`, fullName: 'Staff Upg', role: 'STAFF' },
    }),
    prisma.user.create({
      data: {
        email: `upg-member-${suffix}@example.test`,
        fullName: 'Member Upg',
        phone: '0901234567',
        role: 'MEMBER',
        tier: 'VIP',
        availablePoints: 120,
        lifetimePoints: 12000,
      },
    }),
  ]);
  adminId = admin.id;
  staffId = staff.id;
  memberId = member.id;
  createdUserIds.push(adminId, staffId, memberId);

  const cat = await prisma.category.upsert({
    where: { code: 'TAROT' },
    create: { code: 'TAROT', slug: `tarot-upg-${suffix}` },
    update: {},
  });
  categoryId = cat.id;

  const p1 = await prisma.product.create({
    data: {
      categoryId,
      slug: `gilded-sale-${suffix}`,
      titleVi: `Bộ Mạ Vàng ${suffix}`,
      titleEn: `Gilded Deck ${suffix}`,
      tarotSystem: 'RWS',
      skillLevel: 'BEGINNER',
      isPublished: true,
      variants: {
        create: [
          {
            sku: `UPG-SALE-${suffix}`,
            slug: 'standard',
            nameVi: 'Bản Tiêu Chuẩn',
            price: 600000,
            salePrice: 480000,
            stockQuantity: 10,
            lowStockThreshold: 3,
            edgeFinish: 'Mạ vàng ánh trăng',
          },
          {
            sku: `UPG-OOS-${suffix}`,
            slug: 'collector',
            nameVi: 'Bản Sưu Tầm',
            price: 900000,
            stockQuantity: 0,
            lowStockThreshold: 2,
            allowOrder: false,
            isPreOrder: false,
          },
        ],
      },
    },
    include: { variants: true },
  });
  saleGildedProductId = p1.id;
  saleGildedSlug = p1.slug;
  inStockVariantId = p1.variants.find((v) => v.slug === 'standard')!.id;
  outOfStockVariantId = p1.variants.find((v) => v.slug === 'collector')!.id;
  createdProductIds.push(p1.id);

  const p2 = await prisma.product.create({
    data: {
      categoryId,
      slug: `related-rws-${suffix}`,
      titleVi: `Bộ Liên Quan ${suffix}`,
      titleEn: `Related Deck ${suffix}`,
      tarotSystem: 'RWS',
      skillLevel: 'COLLECTOR',
      isPublished: true,
      variants: {
        create: [
          {
            sku: `UPG-REL-${suffix}`,
            slug: 'standard',
            nameVi: 'Bản Chuẩn',
            price: 550000,
            stockQuantity: 5,
            lowStockThreshold: 2,
          },
        ],
      },
    },
    include: { variants: true },
  });
  relatedProductId = p2.id;
  createdProductIds.push(p2.id);

  const combo = await prisma.combo.create({
    data: {
      slug: `combo-upg-${suffix}`,
      titleVi: `Combo Trăng Rừng ${suffix}`,
      titleEn: `Moon Combo ${suffix}`,
      comboPrice: 950000,
      isPublished: true,
      items: {
        create: [
          { variantId: inStockVariantId, quantity: 1 },
          { variantId: p2.variants[0]!.id, quantity: 1 },
        ],
      },
    },
  });
  createdComboIds.push(combo.id);
});

afterAll(async () => {
  await prisma.backInStockSubscription.deleteMany({
    where: { variantId: { in: [outOfStockVariantId, inStockVariantId] } },
  });
  await prisma.wishlistItem.deleteMany({ where: { userId: { in: createdUserIds } } });
  await prisma.supportConversation.deleteMany({ where: { id: { in: createdConversationIds } } });
  await cleanupAuditLogs({ actorId: { in: createdUserIds } });
  await prisma.pointTransaction.deleteMany({ where: { userId: { in: createdUserIds } } });
  await prisma.refundRecord.deleteMany({ where: { orderId: { in: createdOrderIds } } });
  await prisma.paymentTransaction.deleteMany({ where: { orderId: { in: createdOrderIds } } });
  await prisma.order.deleteMany({ where: { id: { in: createdOrderIds } } });
  await prisma.combo.deleteMany({ where: { id: { in: createdComboIds } } });
  await prisma.product.deleteMany({ where: { id: { in: createdProductIds } } });
  await prisma.voucher.deleteMany({ where: { id: { in: createdVoucherIds } } });
  await prisma.address.deleteMany({ where: { userId: { in: createdUserIds } } });
  await prisma.user.deleteMany({ where: { id: { in: createdUserIds } } });
});

describe('Storefront upgrades (#1, #5, #6, #8)', () => {
  it('filters catalog by onSale and hasEdgeFinish and returns relatedProducts + relatedCombos on PDP', async () => {
    const listRes = await request(app).get(
      `/api/v1/products?q=${suffix}&onSale=true&hasEdgeFinish=true`,
    );
    expect(listRes.status).toBe(200);
    expect(listRes.body.data.map((p: { id: string }) => p.id)).toEqual([saleGildedProductId]);

    const pdpRes = await request(app).get(`/api/v1/products/${saleGildedSlug}?locale=vi`);
    expect(pdpRes.status).toBe(200);
    expect(
      pdpRes.body.data.relatedProducts.some((p: { id: string }) => p.id === relatedProductId),
    ).toBe(true);
    expect(
      pdpRes.body.data.relatedCombos.some(
        (c: { slug: string }) => c.slug === `combo-upg-${suffix}`,
      ),
    ).toBe(true);
  });

  it('supports Member wishlist CRUD and rejects non-member roles', async () => {
    expect((await request(app).get('/api/v1/me/wishlist')).status).toBe(401);
    expect((await request(app).get('/api/v1/me/wishlist').set(auth(staffId))).status).toBe(403);

    const add = await request(app)
      .post('/api/v1/me/wishlist')
      .set(auth(memberId))
      .send({ productId: saleGildedProductId });
    expect(add.status).toBe(201);

    const list = await request(app).get('/api/v1/me/wishlist?locale=vi').set(auth(memberId));
    expect(list.status).toBe(200);
    expect(list.body.data.some((p: { id: string }) => p.id === saleGildedProductId)).toBe(true);

    const del = await request(app)
      .delete(`/api/v1/me/wishlist/${saleGildedProductId}`)
      .set(auth(memberId));
    expect(del.status).toBe(200);

    const after = await request(app).get('/api/v1/me/wishlist?locale=vi').set(auth(memberId));
    expect(after.body.data.some((p: { id: string }) => p.id === saleGildedProductId)).toBe(false);
  });

  it('registers Back-in-Stock alerts, shows demand in Admin Restock Queue, and marks notified on restock', async () => {
    const bad = await request(app)
      .post(`/api/v1/products/variants/${inStockVariantId}/back-in-stock`)
      .send({ email: `wait-${suffix}@example.test` });
    expect(bad.status).toBe(400);

    const sub = await request(app)
      .post(`/api/v1/products/variants/${outOfStockVariantId}/back-in-stock`)
      .send({ email: `wait-${suffix}@example.test`, locale: 'vi' });
    expect(sub.status).toBe(201);
    expect(sub.body.data.subscribed).toBe(true);

    const dashBefore = await request(app).get('/api/v1/admin/dashboard').set(auth(adminId));
    expect(dashBefore.status).toBe(200);
    const queued = dashBefore.body.data.restockQueue.find(
      (v: { id: string }) => v.id === outOfStockVariantId,
    );
    expect(queued).toBeDefined();
    expect(queued.backInStockWaitlistCount).toBeGreaterThanOrEqual(1);

    const adj = await request(app)
      .post('/api/v1/admin/inventory/adjust')
      .set(auth(adminId))
      .send({ variantId: outOfStockVariantId, delta: 4, reason: 'Restock test' });
    expect(adj.status).toBe(200);

    await drainBackInStockQueue();
    const record = await prisma.backInStockSubscription.findUniqueOrThrow({
      where: {
        variantId_email: { variantId: outOfStockVariantId, email: `wait-${suffix}@example.test` },
      },
    });
    expect(record.notifiedAt).not.toBeNull();
  });

  it('allows 1-step Guest -> Member claim-account only after order is PAID with valid guestOrderToken', async () => {
    const guestEmail = `claim-${suffix}@example.test`;
    const order = await prisma.order.create({
      data: {
        orderCode: `WWCLAIM${suffix.toUpperCase()}`,
        customerName: 'Guest Claim',
        customerPhone: '0908887777',
        customerEmail: guestEmail,
        province: 'TP. Hồ Chí Minh',
        district: 'Quận 1',
        ward: 'Bến Nghé',
        street: '12 Lê Lợi',
        shippingMethod: 'SPX_STANDARD',
        status: 'PENDING_PAYMENT',
        paymentStatus: 'UNPAID',
        subtotal: 480000,
        finalAmount: 480000,
        expiresAt: new Date(Date.now() + 600_000),
        items: {
          create: {
            variantId: inStockVariantId,
            productTitle: 'Deck',
            variantName: 'Std',
            unitPrice: 480000,
            quantity: 1,
            stockModeAtBuy: 'IN_STOCK',
          },
        },
      },
    });
    createdOrderIds.push(order.id);
    const token = jwt.sign({}, env.JWT_ACCESS_SECRET, {
      subject: order.id,
      audience: 'guest-order',
      algorithm: 'HS256',
      expiresIn: '1h',
    });

    const unpaid = await request(app)
      .post(`/api/v1/orders/${order.orderCode}/claim-account`)
      .set('x-guest-order-token', token)
      .send({ password: 'Password123' });
    expect(unpaid.status).toBe(400);

    await prisma.order.update({
      where: { id: order.id },
      data: { status: 'PAID', paymentStatus: 'PAID', paidAt: new Date() },
    });

    const noToken = await request(app)
      .post(`/api/v1/orders/${order.orderCode}/claim-account`)
      .send({ password: 'Password123' });
    expect(noToken.status).toBe(401);

    const claimed = await request(app)
      .post(`/api/v1/orders/${order.orderCode}/claim-account`)
      .set('x-guest-order-token', token)
      .send({ password: 'Password123' });
    expect(claimed.status).toBe(201);
    expect(claimed.body.data.user.email).toBe(guestEmail);
    expect(claimed.body.data.order.userId).toBe(claimed.body.data.user.id);
    expect(claimed.headers['set-cookie']?.some((c: string) => c.startsWith('accessToken='))).toBe(
      true,
    );
    createdUserIds.push(claimed.body.data.user.id);

    const dup = await request(app)
      .post(`/api/v1/orders/${order.orderCode}/claim-account`)
      .set('x-guest-order-token', token)
      .send({ password: 'Password123' });
    expect(dup.status).toBe(409);
  });
});

describe('Admin & Staff ERP upgrades (#2, #3 bulk-confirm, #6, #7, #8, #9)', () => {
  it('supports expanded server-side search, Saved View counts, filtered CSV export, and STAFF-only bulk-confirm', async () => {
    const voucher = await prisma.voucher.create({
      data: {
        code: `UPG${suffix.toUpperCase()}`,
        discountType: 'FIXED',
        discountValue: 20000,
        minOrderValue: 100000,
        startAt: new Date(Date.now() - 86400_000),
        endAt: new Date(Date.now() + 86400_000),
      },
    });
    createdVoucherIds.push(voucher.id);

    const o1 = await prisma.order.create({
      data: {
        orderCode: `WWBULK1${suffix.toUpperCase()}`,
        userId: memberId,
        customerName: 'Member Upg',
        customerPhone: '0901234567',
        customerEmail: `bulk-email-${suffix}@example.test`,
        province: 'Hà Nội',
        district: 'Ba Đình',
        ward: 'Kim Mã',
        street: '1 Kim Mã',
        shippingMethod: 'SPX_STANDARD',
        status: 'PAID',
        paymentStatus: 'PAID',
        isFreeShipApplied: true,
        voucherId: voucher.id,
        discountAmount: 20000,
        subtotal: 960000,
        finalAmount: 940000,
        paidAt: new Date(),
        expiresAt: new Date(Date.now() + 600_000),
        trackingCode: `SPXTRK${suffix.toUpperCase()}`,
        items: {
          create: {
            variantId: inStockVariantId,
            productTitle: 'Deck',
            variantName: 'Std',
            unitPrice: 480000,
            quantity: 2,
            stockModeAtBuy: 'IN_STOCK',
          },
        },
        payments: {
          create: {
            sepayTxId: `tx-b1-${suffix}`,
            amount: 940000,
            content: `WWBULK1${suffix.toUpperCase()}`,
            rawPayload: {},
            paidAt: new Date(),
          },
        },
      },
    });
    const o2 = await prisma.order.create({
      data: {
        orderCode: `WWBULK2${suffix.toUpperCase()}`,
        userId: memberId,
        customerName: 'Member Upg',
        customerPhone: '0901234567',
        province: 'Hà Nội',
        district: 'Ba Đình',
        ward: 'Kim Mã',
        street: '1 Kim Mã',
        shippingMethod: 'SPX_STANDARD',
        status: 'PAID',
        paymentStatus: 'PAID',
        hasOrderItem: true,
        expectedEtaDate: new Date(Date.now() - 86400_000),
        subtotal: 480000,
        finalAmount: 480000,
        paidAt: new Date(),
        expiresAt: new Date(Date.now() + 600_000),
        items: {
          create: {
            variantId: inStockVariantId,
            productTitle: 'Deck',
            variantName: 'Std',
            unitPrice: 480000,
            quantity: 1,
            stockModeAtBuy: 'ORDER',
          },
        },
      },
    });
    const o3 = await prisma.order.create({
      data: {
        orderCode: `WWEXP${suffix.toUpperCase()}`,
        customerName: 'Expired Guest',
        customerPhone: '0909998888',
        province: 'Đà Nẵng',
        district: 'Hải Châu',
        ward: 'Thạch Thang',
        street: '2 Bạch Đằng',
        shippingMethod: 'SPX_STANDARD',
        status: 'CANCELLED_EXPIRED',
        paymentStatus: 'UNPAID',
        subtotal: 480000,
        finalAmount: 480000,
        expiresAt: new Date(Date.now() - 600_000),
        items: {
          create: {
            variantId: inStockVariantId,
            productTitle: 'Deck',
            variantName: 'Std',
            unitPrice: 480000,
            quantity: 1,
            stockModeAtBuy: 'IN_STOCK',
          },
        },
      },
    });
    createdOrderIds.push(o1.id, o2.id, o3.id);

    // Search by email & trackingCode on both admin and staff
    const byEmail = await request(app)
      .get(`/api/v1/admin/orders?q=bulk-email-${suffix}`)
      .set(auth(adminId));
    expect(byEmail.status).toBe(200);
    expect(byEmail.body.data.map((o: { id: string }) => o.id)).toEqual([o1.id]);
    expect(byEmail.body.counts).toMatchObject({ all: 1, PAID: 1 });

    const byTracking = await request(app)
      .get(`/api/v1/staff/orders?q=SPXTRK${suffix.toUpperCase()}`)
      .set(auth(staffId));
    expect(byTracking.status).toBe(200);
    expect(byTracking.body.data.map((o: { id: string }) => o.id)).toEqual([o1.id]);

    // Overdue ETA filter
    const overdue = await request(app)
      .get(`/api/v1/staff/orders?overdueEta=true&q=${suffix.toUpperCase()}`)
      .set(auth(staffId));
    expect(overdue.status).toBe(200);
    expect(overdue.body.data.some((o: { id: string }) => o.id === o2.id)).toBe(true);

    // Filtered CSV export
    const csvRes = await request(app)
      .get(`/api/v1/admin/orders/export?q=bulk-email-${suffix}`)
      .set(auth(adminId));
    expect(csvRes.status).toBe(200);
    expect(csvRes.headers['content-type']).toContain('text/csv');
    expect(csvRes.text).toContain(o1.orderCode);
    expect(csvRes.text).not.toContain(o3.orderCode);

    // RBAC: ADMIN cannot bulk-confirm
    expect(
      (
        await request(app)
          .post('/api/v1/staff/orders/bulk-confirm')
          .set(auth(adminId))
          .send({ orderIds: [o1.id] })
      ).status,
    ).toBe(403);

    // STAFF bulk-confirm: confirms o1 (-> CONFIRMED), o2 (-> WAITING_RESTOCK), skips o3 (CANCELLED_EXPIRED)
    const bulkRes = await request(app)
      .post('/api/v1/staff/orders/bulk-confirm')
      .set(auth(staffId))
      .send({ orderIds: [o1.id, o2.id, o3.id] });
    expect(bulkRes.status).toBe(200);
    expect(bulkRes.body.data.confirmedIds).toEqual([o1.id, o2.id]);
    expect(bulkRes.body.data.skipped).toHaveLength(1);
    expect(bulkRes.body.data.skipped[0].id).toBe(o3.id);

    const [updated1, updated2] = await Promise.all([
      prisma.order.findUniqueOrThrow({ where: { id: o1.id } }),
      prisma.order.findUniqueOrThrow({ where: { id: o2.id } }),
    ]);
    expect(updated1.status).toBe('CONFIRMED');
    expect(updated2.status).toBe('WAITING_RESTOCK');

    // Customer 360 context for CSKH
    const conv = await prisma.supportConversation.create({
      data: { type: 'LIVE_CHAT', userId: memberId, orderId: o1.id, status: 'OPEN' },
    });
    createdConversationIds.push(conv.id);

    const ctxRes = await request(app)
      .get(`/api/v1/staff/support/conversations/${conv.id}/context`)
      .set(auth(staffId));
    expect(ctxRes.status).toBe(200);
    expect(ctxRes.body.data.customer.tier).toBe('VIP');
    expect(ctxRes.body.data.totalOrders).toBeGreaterThanOrEqual(2);
    expect(ctxRes.body.data.totalSpent).toBeGreaterThanOrEqual(1420000);
    expect(ctxRes.body.data.recentOrders.length).toBeGreaterThanOrEqual(2);

    // Analytics funnel, customerMetrics, promotionMetrics
    const analyticsRes = await request(app)
      .get('/api/v1/admin/analytics?range=7d')
      .set(auth(adminId));
    expect(analyticsRes.status).toBe(200);
    expect(analyticsRes.body.data.qrFunnel.expiredOrders).toBeGreaterThanOrEqual(1);
    expect(analyticsRes.body.data.customerMetrics.freeShipOrders).toBeGreaterThanOrEqual(1);
    expect(analyticsRes.body.data.promotionMetrics.voucherOrders).toBeGreaterThanOrEqual(1);
    expect(
      analyticsRes.body.data.promotionMetrics.topVouchers.some(
        (v: { code: string }) => v.code === `UPG${suffix.toUpperCase()}`,
      ),
    ).toBe(true);
  });
});
