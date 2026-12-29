import { cleanupAuditLogs } from './helpers/audit-cleanup';
import { selfCancel } from '../src/services/orders.service';
import { randomUUID } from 'node:crypto';
import request from 'supertest';
import jwt from 'jsonwebtoken';
import { env, envSchema } from '../src/config/env';
import {
  lookupRateLimit,
  authRateLimit,
  voucherMissIpRateLimit,
  voucherMissUserRateLimit,
} from '../src/middlewares/rateLimit.middleware';
import { hashPassword } from '../src/lib/crypto';
import { releaseExpiredOrders } from '../src/jobs/release-expired-orders.job';
import { purgeScheduledAccountDeletions } from '../src/jobs/purge-deleted-accounts.job';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { createApp } from '../src/app';
import { prisma } from '../src/lib/prisma';

const app = createApp();
describe('Order validation allocation bounds', () => {
  it.each(['/api/v1/orders/preview', '/api/v1/cart/validate'])(
    'rejects oversized invalid item arrays before traversing elements at %s',
    async (path) => {
      const response = await request(app)
        .post(path)
        .send({ items: Array.from({ length: 10001 }, () => ({})) });
      expect(response.status).toBe(400);
      expect(response.body.error.code).toBe('VALIDATION_ERROR');
      expect(response.body.error.details).toHaveLength(1);
      expect(response.body.error.details[0].field).toBe('items');
    },
  );
  it('rejects oversized invalid voucher arrays before traversing elements', async () => {
    const response = await request(app)
      .post('/api/v1/orders/preview')
      .send({
        items: [{ variantId: randomUUID(), quantity: 1 }],
        voucherCodes: Array.from({ length: 10001 }, () => ({})),
      });
    expect(response.status).toBe(400);
    expect(response.body.error.details).toHaveLength(1);
    expect(response.body.error.details[0].field).toBe('voucherCodes');
  });
});
const suffix = randomUUID();
let productId: string;
let standardId: string;
let saleId: string;
let orderedId: string;
let originalCap: number | null;
const voucherCodes = [`PERCENT-${suffix}`, `FIXED-${suffix}`];
const checkout = (variantId: string, quantity = 1) => ({
  customerName: 'Test checkout',
  customerPhone: '0909123456',
  customerEmail: `checkout-${suffix}@example.com`,
  province: 'TP. Hồ Chí Minh',
  district: 'Quận 1',
  ward: 'Phường 1',
  street: '123 Đường Rừng',
  shippingMethod: 'SPX_STANDARD',
  acceptedPolicy: true,
  locale: 'vi',
  items: [{ variantId, quantity }],
});
describe('Pricing and discounts', () => {
  beforeEach(async () => {
    for (const key of ['::ffff:127.0.0.1', '127.0.0.1']) {
      voucherMissIpRateLimit.resetKey(key);
      voucherMissUserRateLimit.resetKey(key);
    }
    const pending = await prisma.order.findMany({
      where: {
        status: 'PENDING_PAYMENT',
        items: { some: { variantId: { in: [standardId, saleId, orderedId].filter(Boolean) } } },
      },
    });
    for (const order of pending) await selfCancel(order.orderCode, undefined, order.customerPhone);
    // Earlier test fixtures are independent of this case's cancellation window.
    await prisma.order.updateMany({
      where: {
        status: { in: ['CANCELLED_BY_USER', 'CANCELLED_EXPIRED'] },
        items: { some: { variantId: { in: [standardId, saleId, orderedId].filter(Boolean) } } },
      },
      data: { updatedAt: new Date(Date.now() - 61 * 60000) },
    });
  });
  it('rejects development payment credentials, missing Cloudinary/origin secrets, and empty receiving accounts in production', () => {
    const base = {
      NODE_ENV: 'production',
      DATABASE_URL: 'postgresql://localhost/unused?sslmode=require',
      CORS_ORIGIN: 'https://shop.example.com',
      TURNSTILE_SECRET_KEY: 'fixture-turnstile-secret',
      CLOUDINARY_CLOUD_NAME: 'fixture-cloud',
      CLOUDINARY_API_KEY: 'fixture-key',
      CLOUDINARY_API_SECRET: 'fixture-secret',
      CLOUDINARY_UPLOAD_PRESET: 'fixture-signed-preset',
      ORIGIN_VERIFY_SECRET: 'test-only-origin-key-32-characters',
      JWT_ACCESS_SECRET: 'test-only-strong-key-32-characters-long',
      TOTP_ENCRYPTION_KEY: 'test-only-totp-key-32-characters-long',
      SEPAY_WEBHOOK_SECRET: 'test-only-payment-key-32-characters',
      SEPAY_BANK_CODE: 'MBBank',
      SEPAY_ACCOUNT_NUMBER: '123456789',
    };
    expect(envSchema.safeParse(base).success).toBe(true);
    expect(envSchema.safeParse({ ...base, CLOUDINARY_CLOUD_NAME: undefined }).success).toBe(false);
    expect(envSchema.safeParse({ ...base, ORIGIN_VERIFY_SECRET: undefined }).success).toBe(false);
    expect(
      envSchema.safeParse({
        ...base,
        ORIGIN_VERIFY_SECRET: undefined,
        ALLOW_UNVERIFIED_ORIGIN: 'true',
      }).success,
    ).toBe(true);
    expect(envSchema.safeParse({ ...base, ORIGIN_VERIFY_SECRET: 'x'.repeat(31) }).success).toBe(
      false,
    );
    expect(envSchema.safeParse({ ...base, SEPAY_WEBHOOK_SECRET: 'x'.repeat(31) }).success).toBe(
      false,
    );
    expect(envSchema.safeParse({ ...base, SEPAY_WEBHOOK_SECRET: 'x'.repeat(32) }).success).toBe(
      true,
    );
    expect(envSchema.safeParse({ ...base, SEPAY_WEBHOOK_SECRET: 'dev-sepay-secret' }).success).toBe(
      false,
    );
    expect(envSchema.safeParse({ ...base, SEPAY_ACCOUNT_NUMBER: '' }).success).toBe(false);
  });
  beforeAll(async () => {
    const settings = await prisma.storeSetting.upsert({
      where: { id: 'default' },
      create: { id: 'default' },
      update: {},
    });
    originalCap = settings.maxOrderDiscountPercent;
    await prisma.storeSetting.update({
      where: { id: 'default' },
      data: { maxOrderDiscountPercent: 99 },
    });
    const category = await prisma.category.upsert({
      where: { code: 'TAROT' },
      update: {},
      create: { code: 'TAROT', slug: 'tarot' },
    });
    const p = await prisma.product.create({
      data: {
        categoryId: category.id,
        slug: `pricing-${suffix}`,
        titleEn: 'Deck',
        titleVi: 'Bộ bài',
        isPublished: true,
        variants: {
          create: [
            {
              sku: `regular-${suffix}`,
              slug: 'regular',
              nameVi: 'Thường',
              price: 850000,
              stockQuantity: 20,
            },
            {
              sku: `sale-${suffix}`,
              slug: 'sale',
              nameVi: 'Giảm giá',
              price: 850000,
              salePrice: 700000,
              saleStartAt: new Date(Date.now() - 86400000),
              saleEndAt: new Date(Date.now() + 86400000),
              stockQuantity: 20,
            },
            {
              sku: `order-${suffix}`,
              slug: 'order',
              nameVi: 'Đặt hàng',
              price: 850000,
              stockQuantity: 0,
              allowOrder: true,
              etaText: '10–14 ngày',
            },
          ],
        },
      },
      include: { variants: { orderBy: { slug: 'asc' } } },
    });
    productId = p.id;
    standardId = p.variants.find((v) => v.slug === 'regular')!.id;
    saleId = p.variants.find((v) => v.slug === 'sale')!.id;
    orderedId = p.variants.find((v) => v.slug === 'order')!.id;
    await prisma.voucher.createMany({
      data: [
        {
          code: voucherCodes[0]!,
          discountType: 'PERCENT',
          discountValue: 10,
          maxDiscount: 200000,
          startAt: new Date(Date.now() - 86400000),
          endAt: new Date(Date.now() + 86400000),
        },
        {
          code: voucherCodes[1]!,
          discountType: 'FIXED',
          discountValue: 50000,
          startAt: new Date(Date.now() - 86400000),
          endAt: new Date(Date.now() + 86400000),
        },
      ],
    });
  });
  afterAll(async () => {
    await prisma.storeSetting.update({
      where: { id: 'default' },
      data: { maxOrderDiscountPercent: originalCap },
    });
    const where = { customerEmail: `checkout-${suffix}@example.com` };
    const orders = await prisma.order.findMany({ where, select: { id: true } });
    await prisma.paymentTransaction.deleteMany({
      where: { orderId: { in: orders.map((o) => o.id) } },
    });
    await prisma.order.deleteMany({ where });
    await prisma.voucher.deleteMany({ where: { code: { in: voucherCodes } } });
    if (productId) await prisma.product.deleteMany({ where: { id: productId } });
  });
  it('TC-01: ignores client price, persists integer money from DB and immutable snapshots', async () => {
    const body = checkout(standardId);
    const res = await request(app)
      .post('/api/v1/orders')
      .send({
        ...body,
        price: 1000,
        finalAmount: 1,
        items: [{ variantId: standardId, quantity: 1, price: 1000 }],
      });
    expect(res.status).toBe(201);
    expect(res.body.data.finalAmount).toBe(850000);
    expect(Number.isInteger(res.body.data.finalAmount)).toBe(true);
    const saved = await prisma.order.findUniqueOrThrow({
      where: { orderCode: res.body.data.orderCode },
      include: { items: true },
    });
    expect(saved.items[0]?.unitPrice).toBe(850000);
    await prisma.productVariant.update({ where: { id: standardId }, data: { price: 900000 } });
    expect((await prisma.order.findUniqueOrThrow({ where: { id: saved.id } })).finalAmount).toBe(
      850000,
    );
    await prisma.productVariant.update({ where: { id: standardId }, data: { price: 850000 } });
  });
  it('TC-06: selects one best voucher and excludes sale items from its discount base', async () => {
    const res = await request(app)
      .post('/api/v1/orders/preview')
      .send({
        ...checkout(standardId),
        items: [
          { variantId: standardId, quantity: 1 },
          { variantId: saleId, quantity: 1 },
        ],
        voucherCodes,
      });
    expect(res.status).toBe(200);
    expect(res.body.data.subtotal).toBe(1550000);
    expect(res.body.data.discountAmount).toBe(42500);
    expect(res.body.data.discountSource).toBe('VOUCHER');
    expect(res.body.data.finalAmount).toBe(1507500);
    const excluded = await request(app)
      .post('/api/v1/orders/preview')
      .send({ ...checkout(saleId), voucherCode: voucherCodes[0] });
    expect(excluded.status).toBe(400);
    expect(excluded.body.error.code).toBe('VOUCHER_EXCLUDED_SALE_ITEM');
  });
  it('checks the confirmed voucher minimum against full-price items without counting sale items', async () => {
    const basket = {
      ...checkout(standardId),
      items: [
        { variantId: standardId, quantity: 1 },
        { variantId: saleId, quantity: 1 },
      ],
      voucherCode: voucherCodes[0],
    };
    try {
      await prisma.voucher.update({
        where: { code: voucherCodes[0]! },
        data: { minOrderValue: 1000000 },
      });
      const belowMinimum = await request(app).post('/api/v1/orders/preview').send(basket);
      expect(belowMinimum.status).toBe(400);
      expect(belowMinimum.body.error.code).toBe('VOUCHER_INVALID_OR_EXPIRED');
      await prisma.voucher.update({
        where: { code: voucherCodes[0]! },
        data: { minOrderValue: 850000 },
      });
      const atMinimum = await request(app).post('/api/v1/orders/preview').send(basket);
      expect(atMinimum.status).toBe(200);
      expect(atMinimum.body.data.subtotal).toBe(1550000);
      expect(atMinimum.body.data.discountAmount).toBe(42500);
    } finally {
      await prisma.voucher.update({
        where: { code: voucherCodes[0]! },
        data: { minOrderValue: 0 },
      });
    }
  });
  it('TC-15: freeships two SPX items and refuses Guest ORDER checkout', async () => {
    for (const quantity of [1, 2]) {
      const res = await request(app).post('/api/v1/orders').send(checkout(standardId, quantity));
      expect(res.status).toBe(201);
      expect(res.body.data.isFreeShipApplied).toBe(quantity === 2);
      await selfCancel(res.body.data.orderCode, undefined, checkout(standardId).customerPhone);
    }
    const express = await request(app)
      .post('/api/v1/orders/preview')
      .send({ ...checkout(standardId, 2), shippingMethod: 'EXPRESS_HCM' });
    expect(express.status).toBe(200);
    expect(express.body.data.isFreeShipApplied).toBe(false);
    const forbidden = await request(app).post('/api/v1/orders').send(checkout(orderedId));
    expect(forbidden.status).toBe(403);
    expect(forbidden.body.error.code).toBe('GUEST_ORDER_NOT_ALLOWED');
  });
  it('syncs MEMBER cloud cart, protects row ownership and reports changed prices', async () => {
    const member = await prisma.user.create({
      data: { email: `cart-${suffix}@example.com`, fullName: 'Cart member' },
    });
    const other = await prisma.user.create({
      data: { email: `other-cart-${suffix}@example.com`, fullName: 'Other member' },
    });
    const auth = (id: string) => ({
      Authorization: `Bearer ${jwt.sign({ tokenVersion: 0 }, env.JWT_ACCESS_SECRET, { subject: id })}`,
    });
    try {
      const saved = await request(app)
        .post('/api/v1/cart')
        .set(auth(member.id))
        .send({ items: [{ variantId: standardId, quantity: 1 }] });
      expect(saved.status).toBe(200);
      expect(saved.body.data.items).toHaveLength(1);
      const id = saved.body.data.items[0].id;
      expect(
        (await request(app).patch('/api/v1/cart').set(auth(other.id)).send({ id, quantity: 2 }))
          .status,
      ).toBe(404);
      expect(
        (await request(app).patch('/api/v1/cart').set(auth(member.id)).send({ id, quantity: 2 }))
          .status,
      ).toBe(200);
      const checked = await request(app)
        .post('/api/v1/cart/validate')
        .send({ items: [{ variantId: standardId, quantity: 1, previousUnitPrice: 1 }] });
      expect(checked.status).toBe(200);
      expect(checked.body.data.warnings).toContain('PRICE_CHANGED');
      expect((await request(app).delete('/api/v1/cart').set(auth(member.id)).send({})).status).toBe(
        200,
      );
      expect((await request(app).get('/api/v1/cart').set(auth(member.id))).body.data.items).toEqual(
        [],
      );
    } finally {
      await prisma.user.deleteMany({ where: { id: { in: [member.id, other.id] } } });
    }
  });
  it('limits every Guest GET including scoped-token polling', async () => {
    const created = await request(app).post('/api/v1/orders').send(checkout(standardId));
    expect(created.status).toBe(201);
    const reset = () => {
      lookupRateLimit.resetKey('::ffff:127.0.0.1');
      lookupRateLimit.resetKey('127.0.0.1');
    };
    reset();
    try {
      for (let attempt = 0; attempt < 10; attempt++)
        expect(
          (
            await request(app)
              .get(`/api/v1/orders/${created.body.data.orderCode}`)
              .query({ contact: 'wrong@example.com' })
          ).status,
        ).toBe(404);
      expect(
        (
          await request(app)
            .get(`/api/v1/orders/${created.body.data.orderCode}`)
            .query({ contact: 'wrong@example.com' })
        ).status,
      ).toBe(429);
      reset();
      for (let attempt = 0; attempt < 10; attempt++)
        expect(
          (
            await request(app)
              .get(`/api/v1/orders/${created.body.data.orderCode}`)
              .set('x-guest-order-token', created.body.data.guestOrderToken)
          ).status,
        ).toBe(200);
      expect(
        (
          await request(app)
            .get(`/api/v1/orders/${created.body.data.orderCode}`)
            .set('x-guest-order-token', created.body.data.guestOrderToken)
        ).status,
      ).toBe(429);
    } finally {
      reset();
    }
  });
  it('releases both global and per-customer voucher quota after Admin cancels an unpaid order', async () => {
    const admin = await prisma.user.create({
      data: { email: `cancel-admin-${suffix}@example.com`, fullName: 'Admin', role: 'ADMIN' },
    });
    const token = jwt.sign({ tokenVersion: 0 }, env.JWT_ACCESS_SECRET, { subject: admin.id });
    try {
      const first = await request(app)
        .post('/api/v1/orders')
        .send({ ...checkout(standardId), voucherCode: voucherCodes[1] });
      expect(first.status).toBe(201);
      expect(
        (
          await request(app)
            .post(`/api/v1/admin/orders/${first.body.data.id}/cancel`)
            .set('Authorization', `Bearer ${token}`)
            .send({ reason: 'Unpaid cancellation' })
        ).status,
      ).toBe(200);
      const next = await request(app)
        .post('/api/v1/orders')
        .send({ ...checkout(standardId), voucherCode: voucherCodes[1] });
      expect(next.status).toBe(201);
    } finally {
      await cleanupAuditLogs({ actorId: admin.id });
      await prisma.user.delete({ where: { id: admin.id } });
    }
  });
  it('caps points at five percent of full-price goods with integer rounding and a stricter Admin cap', async () => {
    const member = await prisma.user.create({
      data: {
        email: `points-cap-${suffix}@example.com`,
        fullName: 'Points member',
        availablePoints: 1000000,
      },
    });
    const auth = {
      Authorization: `Bearer ${jwt.sign({ tokenVersion: 0 }, env.JWT_ACCESS_SECRET, { subject: member.id })}`,
    };
    const settings = await prisma.storeSetting.findUniqueOrThrow({ where: { id: 'default' } });
    try {
      await prisma.storeSetting.update({
        where: { id: 'default' },
        data: { maxOrderDiscountPercent: 99 },
      });
      await prisma.productVariant.update({ where: { id: standardId }, data: { price: 850001 } });
      const rounded = await request(app)
        .post('/api/v1/orders/preview')
        .set(auth)
        .send({ ...checkout(standardId), redeemPoints: 1000000 });
      expect(rounded.status).toBe(200);
      expect(rounded.body.data.pointsUsed).toBe(42500);
      expect(rounded.body.data.finalAmount).toBe(807501);
      await prisma.productVariant.update({ where: { id: standardId }, data: { price: 850000 } });
      const mixed = {
        ...checkout(standardId),
        items: [
          { variantId: standardId, quantity: 1 },
          { variantId: saleId, quantity: 1 },
        ],
        redeemPoints: 1000000,
      };
      const preview = await request(app).post('/api/v1/orders/preview').set(auth).send(mixed);
      expect(preview.status).toBe(200);
      expect(preview.body.data.subtotal).toBe(1550000);
      expect(preview.body.data.discountSource).toBe('POINTS');
      expect(preview.body.data.pointsUsed).toBe(42500);
      expect(preview.body.data.finalAmount).toBe(1507500);
      const best = await request(app)
        .post('/api/v1/orders/preview')
        .set(auth)
        .send({ ...mixed, voucherCode: voucherCodes[0] });
      expect(best.status).toBe(200);
      expect(best.body.data.discountSource).toBe('VOUCHER_POINTS');
      expect(best.body.data.discountAmount).toBe(85000);
      expect(best.body.data.pointsUsed).toBe(42500);
      expect(best.body.data.finalAmount).toBe(1465000);
      await prisma.storeSetting.update({
        where: { id: 'default' },
        data: { maxOrderDiscountPercent: 1 },
      });
      const stricter = await request(app).post('/api/v1/orders/preview').set(auth).send(mixed);
      expect(stricter.status).toBe(200);
      expect(stricter.body.data.pointsUsed).toBe(8500);
      const saleOnly = await request(app)
        .post('/api/v1/orders/preview')
        .set(auth)
        .send({ ...checkout(saleId), redeemPoints: 1000000 });
      expect(saleOnly.status).toBe(400);
      expect(saleOnly.body.error.code).toBe('VOUCHER_EXCLUDED_SALE_ITEM');
      expect(
        (await prisma.user.findUniqueOrThrow({ where: { id: member.id } })).availablePoints,
      ).toBe(1000000);
    } finally {
      await prisma.productVariant.update({ where: { id: standardId }, data: { price: 850000 } });
      await prisma.storeSetting.update({
        where: { id: 'default' },
        data: { maxOrderDiscountPercent: settings.maxOrderDiscountPercent },
      });
      await prisma.user.delete({ where: { id: member.id } });
    }
  });
  it('selects the best promotion then adds points within the shared Admin cap', async () => {
    const current = await prisma.storeSetting.findUniqueOrThrow({ where: { id: 'default' } });
    const day = new Intl.DateTimeFormat('en-CA', {
      timeZone: 'Asia/Ho_Chi_Minh',
      month: '2-digit',
      day: '2-digit',
    }).formatToParts(new Date());
    const month = Number(day.find((p) => p.type === 'month')!.value),
      date = Number(day.find((p) => p.type === 'day')!.value);
    const member = await prisma.user.create({
      data: {
        email: `offers-${suffix}@example.com`,
        fullName: 'Offers member',
        birthday: new Date(Date.UTC(2000, month - 1, date)),
        availablePoints: 300000,
      },
    });
    const auth = {
      Authorization: `Bearer ${jwt.sign({ tokenVersion: 0 }, env.JWT_ACCESS_SECRET, { subject: member.id })}`,
    };
    const json = await import('@prisma/client');
    try {
      await prisma.storeSetting.update({
        where: { id: 'default' },
        data: {
          maxOrderDiscountPercent: 10,
          birthdayUserOffer: {
            discountType: 'FIXED',
            discountValue: 200000,
            minOrderValue: 0,
            daysBefore: 0,
            daysAfter: 0,
          },
        },
      });
      const body = {
        ...checkout(standardId),
        items: [
          { variantId: standardId, quantity: 1 },
          { variantId: saleId, quantity: 1 },
        ],
        voucherCode: voucherCodes[0],
        redeemPoints: 300000,
      };
      const preview = await request(app).post('/api/v1/orders/preview').set(auth).send(body);
      expect(preview.status).toBe(200);
      expect(preview.body.data.discountAmount).toBe(85000);
      expect(preview.body.data.finalAmount).toBe(1465000);
      expect(preview.body.data.discountSource).toBe('VOUCHER_POINTS');
      expect(preview.body.data.pointsUsed).toBe(42500);
      const birthdayOnly = await request(app)
        .post('/api/v1/orders/preview')
        .set(auth)
        .send({ ...checkout(standardId), items: body.items, redeemPoints: 300000 });
      expect(birthdayOnly.status).toBe(200);
      expect(birthdayOnly.body.data.discountSource).toBe('BIRTHDAY_USER_POINTS');
      expect(birthdayOnly.body.data.discountAmount).toBe(85000);
      expect(birthdayOnly.body.data.pointsUsed).toBe(42500);
      expect(
        (await prisma.user.findUniqueOrThrow({ where: { id: member.id } })).availablePoints,
      ).toBe(300000);
      await prisma.storeSetting.update({
        where: { id: 'default' },
        data: { birthdayUserOffer: json.Prisma.DbNull },
      });
      const created = await request(app)
        .post('/api/v1/orders')
        .set(auth)
        .send({ ...checkout(standardId), redeemPoints: 300000 });
      expect(created.status).toBe(201);
      expect(created.body.data.discountSource).toBe('POINTS');
      expect(created.body.data.pointsUsed).toBe(42500);
      expect(
        (await prisma.user.findUniqueOrThrow({ where: { id: member.id } })).availablePoints,
      ).toBe(257500);
      const cancelled = await request(app)
        .post(`/api/v1/orders/${created.body.data.orderCode}/cancel`)
        .set(auth)
        .send({});
      expect(cancelled.status).toBe(200);
      expect(
        (await prisma.user.findUniqueOrThrow({ where: { id: member.id } })).availablePoints,
      ).toBe(300000);
      expect(
        (
          await request(app)
            .post(`/api/v1/orders/${created.body.data.orderCode}/cancel`)
            .set(auth)
            .send({})
        ).status,
      ).toBe(400);
      await prisma.storeSetting.update({
        where: { id: 'default' },
        data: { maxOrderDiscountPercent: null },
      });
      expect(
        (
          await request(app)
            .post('/api/v1/orders/preview')
            .set(auth)
            .send({ ...checkout(standardId), redeemPoints: 1 })
        ).body.error.code,
      ).toBe('DISCOUNT_LIMIT_NOT_CONFIGURED');
    } finally {
      await prisma.storeSetting.update({
        where: { id: 'default' },
        data: {
          maxOrderDiscountPercent: current.maxOrderDiscountPercent,
          birthdayUserOffer: current.birthdayUserOffer ?? json.Prisma.DbNull,
        },
      });
      await prisma.pointTransaction.deleteMany({ where: { userId: member.id } });
      await prisma.order.deleteMany({ where: { userId: member.id } });
      await prisma.user.delete({ where: { id: member.id } });
    }
  });
  it('persists voucher plus points at five percent each, then cancels both benefits exactly once', async () => {
    const member = await prisma.user.create({
      data: {
        email: `stacked-${suffix}@example.com`,
        fullName: 'Stacked member',
        availablePoints: 300000,
      },
    });
    const auth = {
      Authorization: `Bearer ${jwt.sign({ tokenVersion: 0 }, env.JWT_ACCESS_SECRET, { subject: member.id })}`,
    };
    const beforeVoucher = await prisma.voucher.findUniqueOrThrow({
      where: { code: voucherCodes[0]! },
    });
    const beforeStock = (
      await prisma.productVariant.findUniqueOrThrow({ where: { id: standardId } })
    ).stockQuantity;
    try {
      const created = await request(app)
        .post('/api/v1/orders')
        .set(auth)
        .send({ ...checkout(standardId), voucherCode: voucherCodes[0], redeemPoints: 300000 });
      expect(created.status).toBe(201);
      expect(created.body.data.discountSource).toBe('VOUCHER_POINTS');
      expect(created.body.data.discountAmount).toBe(85000);
      expect(created.body.data.pointsUsed).toBe(42500);
      expect(created.body.data.finalAmount).toBe(765000);
      const saved = await prisma.order.findUniqueOrThrow({ where: { id: created.body.data.id } });
      expect(saved.voucherId).toBe(beforeVoucher.id);
      expect(saved.discountAmount - saved.pointsUsed).toBe(42500);
      expect(
        (await prisma.user.findUniqueOrThrow({ where: { id: member.id } })).availablePoints,
      ).toBe(257500);
      expect(
        (await prisma.voucher.findUniqueOrThrow({ where: { id: beforeVoucher.id } })).usedCount,
      ).toBe(beforeVoucher.usedCount + 1);
      expect(
        (await request(app).post(`/api/v1/orders/${saved.orderCode}/cancel`).set(auth).send({}))
          .status,
      ).toBe(200);
      expect(
        (await request(app).post(`/api/v1/orders/${saved.orderCode}/cancel`).set(auth).send({}))
          .status,
      ).toBe(400);
      expect(
        (await prisma.user.findUniqueOrThrow({ where: { id: member.id } })).availablePoints,
      ).toBe(300000);
      expect(
        (await prisma.voucher.findUniqueOrThrow({ where: { id: beforeVoucher.id } })).usedCount,
      ).toBe(beforeVoucher.usedCount);
      expect(
        (await prisma.productVariant.findUniqueOrThrow({ where: { id: standardId } }))
          .stockQuantity,
      ).toBe(beforeStock);
    } finally {
      await prisma.pointTransaction.deleteMany({ where: { userId: member.id } });
      await prisma.order.deleteMany({ where: { userId: member.id } });
      await prisma.user.delete({ where: { id: member.id } });
    }
  });
  it('rolls back stock, voucher and points if address saving fails, then releases an expired stacked reservation once', async () => {
    const member = await prisma.user.create({
      data: {
        email: `address-checkout-${suffix}@example.com`,
        fullName: 'Member',
        availablePoints: 10000,
      },
    });
    const auth = {
      Authorization: `Bearer ${jwt.sign({ tokenVersion: 0 }, env.JWT_ACCESS_SECRET, { subject: member.id })}`,
    };
    await prisma.address.createMany({
      data: Array.from({ length: 3 }, () => ({
        userId: member.id,
        fullName: 'Member',
        phone: '0909123456',
        province: 'HCM',
        district: '1',
        ward: '1',
        street: '1',
      })),
    });
    const beforeStock = (
      await prisma.productVariant.findUniqueOrThrow({ where: { id: standardId } })
    ).stockQuantity;
    const beforeVoucher = await prisma.voucher.findUniqueOrThrow({
      where: { code: voucherCodes[0]! },
    });
    try {
      const failed = await request(app)
        .post('/api/v1/orders')
        .set(auth)
        .send({
          ...checkout(standardId),
          voucherCode: voucherCodes[0],
          redeemPoints: 1000,
          saveAddress: true,
        });
      expect(failed.status).toBe(400);
      expect(failed.body.error.code).toBe('ADDRESS_LIMIT_REACHED');
      expect(
        (await prisma.productVariant.findUniqueOrThrow({ where: { id: standardId } }))
          .stockQuantity,
      ).toBe(beforeStock);
      expect(
        (await prisma.user.findUniqueOrThrow({ where: { id: member.id } })).availablePoints,
      ).toBe(10000);
      expect(await prisma.order.count({ where: { userId: member.id } })).toBe(0);
      expect(
        (await prisma.voucher.findUniqueOrThrow({ where: { id: beforeVoucher.id } })).usedCount,
      ).toBe(beforeVoucher.usedCount);
      const address = await prisma.address.findFirstOrThrow({ where: { userId: member.id } });
      const created = await request(app)
        .post('/api/v1/orders')
        .set(auth)
        .send({
          ...checkout(standardId),
          voucherCode: voucherCodes[0],
          redeemPoints: 1000,
          saveAddress: true,
          replaceAddressId: address.id,
        });
      expect(created.status).toBe(201);
      expect(await prisma.address.count({ where: { userId: member.id } })).toBe(3);
      expect(created.body.data.discountSource).toBe('VOUCHER_POINTS');
      expect(created.body.data.pointsUsed).toBe(1000);
      expect(
        (await prisma.user.findUniqueOrThrow({ where: { id: member.id } })).availablePoints,
      ).toBe(9000);
      expect(
        (await prisma.voucher.findUniqueOrThrow({ where: { id: beforeVoucher.id } })).usedCount,
      ).toBe(beforeVoucher.usedCount + 1);
      await prisma.order.update({
        where: { id: created.body.data.id },
        data: { expiresAt: new Date(Date.now() - 121000) },
      });
      await Promise.all([releaseExpiredOrders(), releaseExpiredOrders()]);
      expect(
        (await prisma.productVariant.findUniqueOrThrow({ where: { id: standardId } }))
          .stockQuantity,
      ).toBe(beforeStock);
      expect(
        (await prisma.user.findUniqueOrThrow({ where: { id: member.id } })).availablePoints,
      ).toBe(10000);
      expect(
        (await prisma.voucher.findUniqueOrThrow({ where: { id: beforeVoucher.id } })).usedCount,
      ).toBe(beforeVoucher.usedCount);
    } finally {
      await prisma.pointTransaction.deleteMany({ where: { userId: member.id } });
      await prisma.order.deleteMany({ where: { userId: member.id } });
      await prisma.user.delete({ where: { id: member.id } });
    }
  });
  it('enforces voucher perUserLimit across account deletion/re-registration and member/guest switches', async () => {
    const code = `ONCE-${suffix}`;
    const email = `rejoin-${suffix}@example.com`;
    const altEmail = `rejoin-alt-${suffix}@example.com`;
    const guestFirstEmail = `guest-first-${suffix}@example.com`;
    const phone = `09${String(Math.floor(10000000 + Math.random() * 89999999))}`;
    const otherPhone = `08${String(Math.floor(10000000 + Math.random() * 89999999))}`;
    const guestFirstPhone = `07${String(Math.floor(10000000 + Math.random() * 89999999))}`;
    const password = 'Password123';
    const createdUserIds: string[] = [];
    const createdOrderCodes: string[] = [];
    const resetAuthLimit = () => {
      authRateLimit.resetKey('::ffff:127.0.0.1');
      authRateLimit.resetKey('127.0.0.1');
    };
    const authHeader = (id: string) => ({
      Authorization: `Bearer ${jwt.sign({ tokenVersion: 0 }, env.JWT_ACCESS_SECRET, { subject: id })}`,
    });
    await prisma.voucher.create({
      data: {
        code,
        discountType: 'FIXED',
        discountValue: 30000,
        perUserLimit: 1,
        startAt: new Date(Date.now() - 86400000),
        endAt: new Date(Date.now() + 86400000),
      },
    });
    resetAuthLimit();
    try {
      const original = await prisma.user.create({
        data: {
          email,
          fullName: 'Original Member',
          phone,
          passwordHash: await hashPassword(password),
        },
      });
      createdUserIds.push(original.id);

      const firstOrder = await request(app)
        .post('/api/v1/orders')
        .set(authHeader(original.id))
        .send({
          ...checkout(standardId),
          customerEmail: email,
          customerPhone: phone,
          voucherCode: code,
        });
      expect(firstOrder.status).toBe(201);
      createdOrderCodes.push(firstOrder.body.data.orderCode);

      // An unfinished order must now block deletion; complete this fixture before
      // exercising voucher identity retention through deletion/re-registration.
      const blocked = await request(app)
        .post('/api/v1/me/delete-account')
        .set(authHeader(original.id))
        .send({ password });
      expect(blocked.status).toBe(409);
      expect(blocked.body.error.code).toBe('ACCOUNT_HAS_ACTIVE_ORDERS');
      await prisma.order.update({
        where: { orderCode: firstOrder.body.data.orderCode },
        data: {
          status: 'COMPLETED',
          paymentStatus: 'PAID',
          paidAt: new Date(),
          completedAt: new Date(),
        },
      });

      // Member requests deletion (7-day queue reserves email until purged)
      const deleted = await request(app)
        .post('/api/v1/me/delete-account')
        .set(authHeader(original.id))
        .send({ password });
      expect(deleted.status).toBe(200);
      expect(
        (
          await request(app)
            .post('/api/v1/auth/register')
            .send({ email, password, fullName: 'Too Early', phone })
        ).status,
      ).toBe(409);

      // After 7 days, purge job anonymizes PII and frees the email & phone
      await purgeScheduledAccountDeletions(new Date(Date.now() + 8 * 86400_000));

      // Re-register with the exact same email & phone
      const reregistered = await request(app)
        .post('/api/v1/auth/register')
        .send({ email, password, fullName: 'Rejoined Member', phone });
      expect(reregistered.status).toBe(201);
      const rejoinedId = reregistered.body.data.id as string;
      createdUserIds.push(rejoinedId);

      // Blocked on preview AND checkout for the re-registered member
      const previewSameEmail = await request(app)
        .post('/api/v1/orders/preview')
        .set(authHeader(rejoinedId))
        .send({ items: [{ variantId: standardId, quantity: 1 }], voucherCode: code });
      expect(previewSameEmail.status).toBe(400);
      expect(previewSameEmail.body.error.code).toBe('VOUCHER_INVALID_OR_EXPIRED');

      const orderSameEmail = await request(app)
        .post('/api/v1/orders')
        .set(authHeader(rejoinedId))
        .send({
          ...checkout(standardId),
          customerEmail: email,
          customerPhone: otherPhone,
          voucherCode: code,
        });
      expect(orderSameEmail.status).toBe(400);
      expect(orderSameEmail.body.error.code).toBe('VOUCHER_INVALID_OR_EXPIRED');

      // Re-register with a brand new email, but reuse the old phone at checkout -> still blocked
      const altMember = await prisma.user.create({
        data: { email: altEmail, fullName: 'Alt Email Member' },
      });
      createdUserIds.push(altMember.id);
      const orderSamePhone = await request(app)
        .post('/api/v1/orders')
        .set(authHeader(altMember.id))
        .send({
          ...checkout(standardId),
          customerEmail: altEmail,
          customerPhone: phone,
          voucherCode: code,
        });
      expect(orderSamePhone.status).toBe(400);
      expect(orderSamePhone.body.error.code).toBe('VOUCHER_INVALID_OR_EXPIRED');

      // Checkout as Guest with the deleted member's email or phone -> still blocked
      const guestReuseEmail = await request(app)
        .post('/api/v1/orders')
        .send({
          ...checkout(standardId),
          customerEmail: email,
          customerPhone: otherPhone,
          voucherCode: code,
        });
      expect(guestReuseEmail.status).toBe(400);
      expect(guestReuseEmail.body.error.code).toBe('VOUCHER_INVALID_OR_EXPIRED');

      // Guest uses voucher first, then registers as Member with same email -> blocked
      const guestOrder = await request(app)
        .post('/api/v1/orders')
        .send({
          ...checkout(standardId),
          customerEmail: guestFirstEmail,
          customerPhone: guestFirstPhone,
          voucherCode: code,
        });
      expect(guestOrder.status).toBe(201);
      createdOrderCodes.push(guestOrder.body.data.orderCode);

      const newMemberAfterGuest = await prisma.user.create({
        data: { email: guestFirstEmail, fullName: 'New Member After Guest' },
      });
      createdUserIds.push(newMemberAfterGuest.id);
      const previewAfterGuest = await request(app)
        .post('/api/v1/orders/preview')
        .set(authHeader(newMemberAfterGuest.id))
        .send({ items: [{ variantId: standardId, quantity: 1 }], voucherCode: code });
      expect(previewAfterGuest.status).toBe(400);
      expect(previewAfterGuest.body.error.code).toBe('VOUCHER_INVALID_OR_EXPIRED');
    } finally {
      resetAuthLimit();
      if (createdOrderCodes.length) {
        const orders = await prisma.order.findMany({
          where: { orderCode: { in: createdOrderCodes } },
          select: { id: true, orderCode: true, customerPhone: true, status: true },
        });
        for (const o of orders) {
          if (o.status === 'PENDING_PAYMENT')
            await selfCancel(o.orderCode, undefined, o.customerPhone);
        }
        await prisma.order.deleteMany({ where: { orderCode: { in: createdOrderCodes } } });
      }
      if (createdUserIds.length) {
        await prisma.authToken.deleteMany({ where: { userId: { in: createdUserIds } } });
        await prisma.user.deleteMany({ where: { id: { in: createdUserIds } } });
      }
      await prisma.voucher.deleteMany({ where: { code } });
    }
  });

  it('excludes PRE_ORDER decks from automatic SPX freeship threshold', async () => {
    const preOrder = await prisma.productVariant.create({
      data: {
        productId,
        sku: `preorder-${suffix}`,
        slug: 'pre-order',
        nameVi: 'Đặt trước',
        price: 850000,
        stockQuantity: 0,
        isPreOrder: true,
        etaText: '30 ngày',
      },
    });
    try {
      const twoPreOrder = await request(app)
        .post('/api/v1/orders/preview')
        .send({
          items: [{ variantId: preOrder.id, quantity: 2 }],
          shippingMethod: 'SPX_STANDARD',
        });
      expect(twoPreOrder.status).toBe(200);
      expect(twoPreOrder.body.data.isFreeShipApplied).toBe(false);

      const oneStockOnePreOrder = await request(app)
        .post('/api/v1/orders/preview')
        .send({
          items: [
            { variantId: standardId, quantity: 1 },
            { variantId: preOrder.id, quantity: 1 },
          ],
          shippingMethod: 'SPX_STANDARD',
        });
      expect(oneStockOnePreOrder.status).toBe(200);
      expect(oneStockOnePreOrder.body.data.isFreeShipApplied).toBe(false);

      const oneStockOneOrder = await request(app)
        .post('/api/v1/orders/preview')
        .send({
          items: [
            { variantId: standardId, quantity: 1 },
            { variantId: orderedId, quantity: 1 },
          ],
          shippingMethod: 'SPX_STANDARD',
        });
      expect(oneStockOneOrder.status).toBe(200);
      expect(oneStockOneOrder.body.data.isFreeShipApplied).toBe(true);

      const twoStockOnePreOrder = await request(app)
        .post('/api/v1/orders/preview')
        .send({
          items: [
            { variantId: standardId, quantity: 2 },
            { variantId: preOrder.id, quantity: 1 },
          ],
          shippingMethod: 'SPX_STANDARD',
        });
      expect(twoStockOnePreOrder.status).toBe(200);
      expect(twoStockOnePreOrder.body.data.isFreeShipApplied).toBe(true);
    } finally {
      await prisma.productVariant.deleteMany({ where: { id: preOrder.id } });
    }
  });
});
