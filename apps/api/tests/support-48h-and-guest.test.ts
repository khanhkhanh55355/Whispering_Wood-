import { cleanupAuditLogs } from './helpers/audit-cleanup';
import { randomUUID } from 'node:crypto';
import { createHash } from 'node:crypto';
import jwt from 'jsonwebtoken';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { createApp } from '../src/app';
import { prisma } from '../src/lib/prisma';
import { env } from '../src/config/env';
import * as emailAdapter from '../src/integrations/resend.adapter';
import { lookupRateLimit } from '../src/middlewares/rateLimit.middleware';

const app = createApp();
const suffix = randomUUID();
const orderStamp = Date.now();
const orderCodes = [`WW${orderStamp}23`, `WW${orderStamp}25`];
const conversationIds: string[] = [];
describe('Transactional email templates', () => {
  it('renders customer-facing Vietnamese content without exposing internal payload keys', async () => {
    const saved = env.RESEND_API_KEY;
    env.RESEND_API_KEY = 'test-resend-key';
    const sent = vi.fn().mockResolvedValue({ ok: true });
    vi.stubGlobal('fetch', sent);
    try {
      await emailAdapter.sendEmail('ORDER_PAID', 'test@example.com', {
        orderCode: 'WW123',
        finalAmount: 500000,
        actualPaid: 550000,
        items: 'Bộ bài — Standard: 1 × 500000 VNĐ',
        expectedEtaText: '7 ngày',
        shippingNote: 'Được Freeship SPX',
      });
      const paid = JSON.parse(sent.mock.calls[0]![1].body);
      expect(paid.text).toContain('Thực nhận: 550.000 VNĐ');
      expect(paid.text).toContain('Sản phẩm:');
      expect(paid.text).not.toContain('actualPaid:');
      await emailAdapter.sendEmail('ORDER_SHIPPED', 'test@example.com', {
        orderCode: 'WW123',
        trackingCode: 'SPX123',
        trackingUrl: 'https://spx.vn/track?SPX123',
      });
      expect(JSON.parse(sent.mock.calls[1]![1].body).text).toContain('Mã vận đơn: SPX123');
      await emailAdapter.sendEmail('ORDER_ETA_DELAYED', 'test@example.com', {
        orderCode: 'WW123',
        oldEta: '7 ngày',
        expectedEtaText: '10 ngày',
        reason: 'Nhà cung cấp giao chậm',
      });
      expect(JSON.parse(sent.mock.calls[2]![1].body).text).toContain('ETA mới: 10 ngày');
      await emailAdapter.sendEmail('TICKET_REPLIED', 'test@example.com', {
        ticketCode: 'TK123',
        orderCode: 'WW123',
        message: 'Shop đang kiểm tra',
      });
      expect(JSON.parse(sent.mock.calls[3]![1].body).text).toContain(
        'Phản hồi của shop:\nShop đang kiểm tra',
      );
      for (const type of ['AUTH_VERIFY', 'AUTH_RESET'] as const)
        await emailAdapter.sendEmail(type, 'test@example.com', {
          link: 'https://shop.example.com/token',
        });
      expect(JSON.parse(sent.mock.calls[4]![1].body).text).toContain(
        'https://shop.example.com/token',
      );
      expect(JSON.parse(sent.mock.calls[5]![1].body).text).toContain('15 phút');
    } finally {
      env.RESEND_API_KEY = saved;
      vi.unstubAllGlobals();
    }
  });
});
describe('Guest support and ticket window', () => {
  beforeAll(async () => {
    for (const [index, hours] of [23, 25].entries())
      await prisma.order.create({
        data: {
          orderCode: orderCodes[index]!,
          customerName: 'Support test',
          customerEmail: `${suffix}@example.com`,
          customerPhone: '0909123456',
          province: 'TP. Hồ Chí Minh',
          district: '1',
          ward: '1',
          street: '1',
          shippingMethod: 'SPX_STANDARD',
          status: 'COMPLETED',
          paymentStatus: 'PAID',
          subtotal: 500000,
          finalAmount: 500000,
          expiresAt: new Date(),
          completedAt: new Date(Date.now() - hours * 3600000),
        },
      });
  });
  afterAll(async () => {
    await prisma.supportConversation.deleteMany({
      where: {
        OR: [{ id: { in: conversationIds } }, { order: { orderCode: { in: orderCodes } } }],
      },
    });
    await prisma.order.deleteMany({ where: { orderCode: { in: orderCodes } } });
  });
  it('TC-09: refuses orderCode-only lookup and creates anonymous live chat without name or phone', async () => {
    const incomplete = await request(app)
      .post('/api/v1/orders/lookup')
      .send({ orderCode: orderCodes[0] });
    expect(incomplete.status).toBe(400);
    const wrong = await request(app)
      .post('/api/v1/orders/lookup')
      .send({ orderCode: orderCodes[0], contact: 'wrong@example.com' });
    expect(wrong.status).toBe(404);
    const valid = await request(app)
      .post('/api/v1/orders/lookup')
      .send({ orderCode: orderCodes[0], contact: '0909123456' });
    expect(valid.status).toBe(200);
    const session = await request(app).post('/api/v1/support/live-chat/session').send({});
    expect(session.status).toBe(201);
    expect(session.body.data.guestSessionToken).toMatch(/^[0-9a-f-]{36}$/i);
    conversationIds.push(session.body.data.conversationId);
    const token = session.body.data.guestSessionToken;
    const sent = await request(app)
      .post('/api/v1/support/live-chat/messages')
      .set('x-guest-chat-token', token)
      .send({ body: 'Xin tư vấn bộ bài' });
    expect(sent.status).toBe(201);
    const messages = await request(app)
      .get('/api/v1/support/live-chat/messages')
      .set('x-guest-chat-token', token);
    expect(messages.status).toBe(200);
    expect(messages.body.data).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ body: 'Xin tư vấn bộ bài', senderType: 'CUSTOMER' }),
      ]),
    );
    expect(
      (
        await request(app)
          .get('/api/v1/support/live-chat/messages')
          .set('x-guest-chat-token', randomUUID())
      ).status,
    ).toBe(401);
  });
  it('TC-13: creates a verified Guest ticket at hour23 and refuses hour25 with exact code', async () => {
    const body = {
      contact: '0909123456',
      subject: 'Cần hỗ trợ đơn hàng',
      body: 'Xin kiểm tra giúp đơn hàng',
    };
    const early = await request(app)
      .post('/api/v1/support/tickets')
      .send({ ...body, orderCode: orderCodes[0] });
    expect(early.status).toBe(201);
    expect(early.body.data.ticketCode).toBeTruthy();
    const late = await request(app)
      .post('/api/v1/support/tickets')
      .send({ ...body, orderCode: orderCodes[1] });
    expect(late.status).toBe(400);
    expect(late.body.error.code).toBe('TICKET_WINDOW_EXPIRED_24H');
    expect(
      await prisma.supportConversation.count({ where: { order: { orderCode: orderCodes[1] } } }),
    ).toBe(0);
  });
  it('limits anonymous messages and signs only controlled media upload parameters', async () => {
    const session = await request(app).post('/api/v1/support/live-chat/session').send({});
    expect(session.status).toBe(201);
    conversationIds.push(session.body.data.conversationId);
    const token = session.body.data.guestSessionToken;
    for (let i = 0; i < 20; i++)
      expect(
        (
          await request(app)
            .post('/api/v1/support/live-chat/messages')
            .set('x-guest-chat-token', token)
            .send({ body: `Tin ${i}` })
        ).status,
      ).toBe(201);
    expect(
      (
        await request(app)
          .post('/api/v1/support/live-chat/messages')
          .set('x-guest-chat-token', token)
          .send({ body: 'Quá giới hạn' })
      ).status,
    ).toBe(429);
    expect(
      (
        await request(app)
          .post('/api/v1/support/media/sign')
          .send({ mimeType: 'image/png', sizeBytes: 1000 })
      ).status,
    ).toBe(401);
    const saved = {
      CLOUDINARY_CLOUD_NAME: env.CLOUDINARY_CLOUD_NAME,
      CLOUDINARY_API_KEY: env.CLOUDINARY_API_KEY,
      CLOUDINARY_API_SECRET: env.CLOUDINARY_API_SECRET,
    };
    Object.assign(env, {
      CLOUDINARY_CLOUD_NAME: 'test-cloud',
      CLOUDINARY_API_KEY: 'test-key',
      CLOUDINARY_API_SECRET: 'test-secret',
    });
    try {
      const rejected = await request(app)
        .post('/api/v1/support/media/sign')
        .set('x-guest-chat-token', token)
        .send({ mimeType: 'image/svg+xml', sizeBytes: 1000 });
      expect(rejected.status).toBe(400);
      const response = await request(app)
        .post('/api/v1/support/media/sign')
        .set('x-guest-chat-token', token)
        .send({ mimeType: 'image/png', sizeBytes: 1000 });
      expect(response.status).toBe(200);
      expect(response.body.data.params.folder).toBe(
        `whispering/tickets/${session.body.data.conversationId}`,
      );
      expect(response.body.data.params.overwrite).toBe(false);
      expect(response.body.data.params.allowed_formats).toBe('jpg,jpeg,png,webp');
      const input = Object.entries(response.body.data.params)
        .sort(([a], [b]) => a.localeCompare(b))
        .map(([key, value]) => `${key}=${value}`)
        .join('&');
      expect(response.body.data.signature).toBe(
        createHash('sha1')
          .update(input + 'test-secret')
          .digest('hex'),
      );
      expect(response.body.data.apiSecret).toBeUndefined();
    } finally {
      Object.assign(env, saved);
    }
  });
});

describe('STAFF operations and support ownership (TC-10, TC-13, TC-14)', () => {
  const ownerIds: string[] = [];
  const orderIds: string[] = [];
  const chatIds: string[] = [];
  let staffId: string;
  let adminId: string;
  let memberId: string;
  let outsiderId: string;
  let productId: string;
  let serial = 0;
  const auth = (id: string) => ({
    Authorization: `Bearer ${jwt.sign({ tokenVersion: 0 }, env.JWT_ACCESS_SECRET, { subject: id })}`,
  });
  const address = {
    fullName: 'Khách hàng',
    phone: '0909123456',
    province: 'TP. Hồ Chí Minh',
    district: '1',
    ward: '1',
    street: '1',
  };
  async function paidOrder(
    options: {
      hasOrderItem?: boolean;
      status?: 'PAID' | 'SHIPPING' | 'REFUNDED';
      completedAt?: Date;
    } = {},
  ) {
    const order = await prisma.order.create({
      data: {
        orderCode: `WWD${Date.now()}${serial++}`,
        userId: memberId,
        customerName: 'Khách hàng',
        customerEmail: `${suffix}@example.com`,
        customerPhone: '0909123456',
        province: 'TP. Hồ Chí Minh',
        district: '1',
        ward: '1',
        street: '1',
        shippingMethod: 'SPX_STANDARD',
        status: options.status ?? 'PAID',
        paymentStatus: options.status === 'REFUNDED' ? 'REFUNDED' : 'PAID',
        subtotal: 500000,
        finalAmount: 500000,
        expiresAt: new Date(),
        hasOrderItem: options.hasOrderItem ?? false,
        completedAt: options.completedAt,
        payments: {
          create: {
            sepayTxId: `staff-${suffix}-${serial}`,
            amount: 500000,
            content: 'Test payment',
            rawPayload: {},
            paidAt: new Date(),
          },
        },
      },
    });
    orderIds.push(order.id);
    return order;
  }
  beforeAll(async () => {
    for (const role of ['STAFF', 'ADMIN', 'MEMBER', 'MEMBER'] as const) {
      const user = await prisma.user.create({
        data: { email: `staff-${suffix}-${ownerIds.length}@example.com`, fullName: role, role },
      });
      ownerIds.push(user.id);
    }
    [staffId, adminId, memberId, outsiderId] = ownerIds as [string, string, string, string];
    const category = await prisma.category.upsert({
      where: { code: 'TAROT' },
      update: {},
      create: { code: 'TAROT', slug: 'tarot' },
    });
    const product = await prisma.product.create({
      data: {
        categoryId: category.id,
        slug: `staff-${suffix}`,
        titleVi: 'Bộ bài hỗ trợ',
        titleEn: 'Support deck',
        isPublished: true,
      },
    });
    productId = product.id;
  });
  afterAll(async () => {
    await prisma.supportConversation.deleteMany({
      where: {
        OR: [{ id: { in: chatIds } }, { orderId: { in: orderIds } }, { userId: { in: ownerIds } }],
      },
    });
    await prisma.pointTransaction.deleteMany({ where: { userId: { in: ownerIds } } });
    await prisma.refundRecord.deleteMany({ where: { orderId: { in: orderIds } } });
    await prisma.paymentTransaction.deleteMany({ where: { orderId: { in: orderIds } } });
    await cleanupAuditLogs({ actorId: { in: ownerIds } });
    await prisma.order.deleteMany({ where: { id: { in: orderIds } } });
    if (productId) await prisma.product.deleteMany({ where: { id: productId } });
    await prisma.user.deleteMany({ where: { id: { in: ownerIds } } });
  });
  it('TC-10: separates operational STAFF endpoints from Guest, MEMBER and ADMIN', async () => {
    expect((await request(app).get('/api/v1/staff/dashboard')).status).toBe(401);
    for (const id of [memberId, adminId])
      expect((await request(app).get('/api/v1/staff/dashboard').set(auth(id))).status).toBe(403);
    const dashboard = await request(app).get('/api/v1/staff/dashboard').set(auth(staffId));
    expect(dashboard.status).toBe(200);
    expect(dashboard.body.data.revenue).toBeUndefined();
    expect(dashboard.body.data.netRevenue).toBeUndefined();
    expect(
      (await request(app).get('/api/v1/staff/inventory/status').set(auth(staffId))).status,
    ).toBe(200);
    expect(
      (await request(app).post('/api/v1/admin/inventory/adjust').set(auth(staffId)).send({}))
        .status,
    ).toBe(403);
    expect((await request(app).get('/api/v1/admin/dashboard').set(auth(staffId))).status).toBe(403);
    const admin = await request(app).get('/api/v1/admin/dashboard').set(auth(adminId));
    expect(admin.status).toBe(200);
    expect(admin.body.data).toHaveProperty('netRevenue');
    expect(Number.isInteger(admin.body.data.lowStockCount)).toBe(true);
    expect(admin.body.data.lowStockCount).toBeGreaterThanOrEqual(admin.body.data.lowStock.length);
    expect(admin.body.data.lateOrdersCount).toBe(dashboard.body.data.lateOrders);
  });
  it('bounds invalid attachment details and cannot bypass MEMBER message quota with a rotated Guest header', async () => {
    const session = await request(app)
      .post('/api/v1/support/live-chat/session')
      .set(auth(outsiderId))
      .send({});
    expect(session.status).toBe(201);
    const malformed = await request(app)
      .post('/api/v1/support/live-chat/messages')
      .set(auth(outsiderId))
      .send({ body: 'Test', attachments: Array(9000).fill('invalid') });
    expect(malformed.status).toBe(400);
    expect(malformed.body.error.details.length).toBeLessThanOrEqual(2);
    for (let i = 0; i < 19; i++)
      expect(
        (
          await request(app)
            .post('/api/v1/support/live-chat/messages')
            .set(auth(outsiderId))
            .set('x-guest-chat-token', randomUUID())
            .send({ body: `Tin ${i}` })
        ).status,
      ).toBe(201);
    const exceeded = await request(app)
      .post('/api/v1/support/live-chat/messages')
      .set(auth(outsiderId))
      .set('x-guest-chat-token', randomUUID())
      .send({ body: 'Quá hạn mức' });
    expect(exceeded.status).toBe(429);
  });
  it('keeps each customer message within the documented five-attachment limit', async () => {
    expect(
      (await request(app).post('/api/v1/support/live-chat/session').set(auth(memberId)).send({}))
        .status,
    ).toBe(201);
    const result = await request(app)
      .post('/api/v1/support/live-chat/messages')
      .set(auth(memberId))
      .send({
        body: 'Sáu ảnh',
        attachments: Array.from(
          { length: 6 },
          (_, i) => `https://res.cloudinary.com/demo/image/upload/test${i}.png`,
        ),
      });
    expect(result.status).toBe(400);
    expect(result.body.error.details).toHaveLength(1);
  });
  it('validates the documented five-file review limit before processing a review', async () => {
    const result = await request(app)
      .post(`/api/v1/products/${productId}/reviews`)
      .set(auth(memberId))
      .send({
        rating: 5,
        comment: 'Đánh giá',
        mediaUrls: Array.from(
          { length: 6 },
          (_, i) => `https://res.cloudinary.com/demo/image/upload/review${i}.png`,
        ),
      });
    expect(result.status).toBe(400);
    expect(result.body.error.code).toBe('VALIDATION_ERROR');
    expect(result.body.error.details).toHaveLength(1);
  });
  it('runs PAID → CONFIRMED → PACKING → SHIPPING → COMPLETED and sends tracking once', async () => {
    const order = await paidOrder();
    const email = vi.spyOn(emailAdapter, 'sendEmail').mockResolvedValue(undefined);
    try {
      const skipped = await request(app)
        .post(`/api/v1/staff/orders/${order.id}/tracking`)
        .set(auth(staffId))
        .send({ trackingCode: 'SPXVN123456' });
      expect(skipped.status).toBe(400);
      expect(
        (
          await request(app)
            .post(`/api/v1/staff/orders/${order.id}/confirm`)
            .set(auth(staffId))
            .send({})
        ).body.data.status,
      ).toBe('CONFIRMED');
      expect(
        (
          await request(app)
            .post(`/api/v1/staff/orders/${order.id}/pack`)
            .set(auth(staffId))
            .send({})
        ).body.data.status,
      ).toBe('PACKING');
      const shipped = await request(app)
        .post(`/api/v1/staff/orders/${order.id}/tracking`)
        .set(auth(staffId))
        .send({ trackingCode: 'SPXVN123456' });
      expect(shipped.status).toBe(200);
      expect(shipped.body.data.status).toBe('SHIPPING');
      expect(shipped.body.data.trackingUrl).toContain('https://spx.vn/track');
      expect(shipped.body.data.trackingUrl).toContain('SPXVN123456');
      expect(email.mock.calls.filter(([type]) => type === 'ORDER_SHIPPED')).toHaveLength(1);
      const completed = await request(app)
        .post(`/api/v1/staff/orders/${order.id}/complete`)
        .set(auth(staffId))
        .send({});
      expect(completed.status).toBe(200);
      expect(completed.body.data.status).toBe('COMPLETED');
      expect(
        await prisma.pointTransaction.count({
          where: { userId: memberId, orderId: order.id, type: 'EARN_ORDER', points: 500 },
        }),
      ).toBe(1);
      const replay = await request(app)
        .post(`/api/v1/staff/orders/${order.id}/complete`)
        .set(auth(staffId))
        .send({});
      expect(replay.status).toBe(200);
      expect(
        await prisma.pointTransaction.count({ where: { orderId: order.id, type: 'EARN_ORDER' } }),
      ).toBe(1);
    } finally {
      email.mockRestore();
    }
  });
  it('reserves only late ORDER components when packing, atomically and once', async () => {
    const ready = await prisma.productVariant.create({
      data: {
        productId,
        sku: `ready-${suffix}`,
        slug: 'ready',
        nameVi: 'Có sẵn',
        price: 100000,
        stockQuantity: 4,
      },
    });
    const delayed = await prisma.productVariant.create({
      data: {
        productId,
        sku: `late-${suffix}`,
        slug: 'late',
        nameVi: 'Order',
        price: 200000,
        stockQuantity: 1,
        allowOrder: true,
        etaText: '7 ngày',
      },
    });
    const order = await paidOrder({ hasOrderItem: true });
    await prisma.orderItem.createMany({
      data: [
        {
          orderId: order.id,
          variantId: ready.id,
          productTitle: 'Bộ bài',
          variantName: 'Có sẵn',
          unitPrice: 100000,
          quantity: 1,
          stockModeAtBuy: 'IN_STOCK',
        },
        {
          orderId: order.id,
          variantId: delayed.id,
          productTitle: 'Bộ bài',
          variantName: 'Order',
          unitPrice: 200000,
          quantity: 2,
          stockModeAtBuy: 'ORDER',
        },
      ],
    });
    await prisma.inventoryLog.create({
      data: {
        variantId: ready.id,
        delta: -1,
        afterStock: 4,
        reason: 'RESERVE_ORDER',
        referenceId: order.orderCode,
      },
    });
    expect(
      (
        await request(app)
          .post(`/api/v1/staff/orders/${order.id}/confirm`)
          .set(auth(staffId))
          .send({})
      ).body.data.status,
    ).toBe('WAITING_RESTOCK');
    const insufficient = await request(app)
      .post(`/api/v1/staff/orders/${order.id}/pack`)
      .set(auth(staffId))
      .send({});
    expect(insufficient.status).toBe(409);
    expect((await prisma.order.findUniqueOrThrow({ where: { id: order.id } })).status).toBe(
      'WAITING_RESTOCK',
    );
    expect(
      (await prisma.productVariant.findUniqueOrThrow({ where: { id: delayed.id } })).stockQuantity,
    ).toBe(1);
    await prisma.productVariant.update({ where: { id: delayed.id }, data: { stockQuantity: 2 } });
    const packed = await Promise.all(
      [1, 2].map(() =>
        request(app).post(`/api/v1/staff/orders/${order.id}/pack`).set(auth(staffId)).send({}),
      ),
    );
    expect(packed.some((result) => result.status === 200)).toBe(true);
    expect(packed.every((result) => [200, 400].includes(result.status))).toBe(true);
    expect(
      (await prisma.productVariant.findUniqueOrThrow({ where: { id: ready.id } })).stockQuantity,
    ).toBe(4);
    expect(
      (await prisma.productVariant.findUniqueOrThrow({ where: { id: delayed.id } })).stockQuantity,
    ).toBe(0);
    expect(
      await prisma.inventoryLog.count({
        where: { variantId: delayed.id, referenceId: order.orderCode, delta: -2 },
      }),
    ).toBe(1);
  });
  it('TC-10: edits only shipping fields before SHIPPING with reason and audit', async () => {
    const order = await paidOrder();
    const forbidden = await request(app)
      .patch(`/api/v1/staff/orders/${order.id}/shipping-info`)
      .set(auth(staffId))
      .send({ finalAmount: 1, reason: 'Sửa hộ' });
    expect(forbidden.status).toBe(403);
    expect(forbidden.body.error.code).toBe('STAFF_EDIT_FORBIDDEN_FIELD');
    expect(
      (
        await request(app)
          .patch(`/api/v1/staff/orders/${order.id}/shipping-info`)
          .set(auth(staffId))
          .send({ street: 'Đường mới' })
      ).status,
    ).toBe(400);
    const edited = await request(app)
      .patch(`/api/v1/staff/orders/${order.id}/shipping-info`)
      .set(auth(staffId))
      .send({ street: 'Đường mới', reason: 'Khách đổi địa chỉ' });
    expect(edited.status).toBe(200);
    expect(edited.body.data.street).toBe('Đường mới');
    expect((await prisma.order.findUniqueOrThrow({ where: { id: order.id } })).finalAmount).toBe(
      500000,
    );
    expect(
      await prisma.auditLog.count({
        where: { actorId: staffId, entityId: order.id, action: 'ORDER_SHIPPING_INFO_UPDATE' },
      }),
    ).toBe(1);
    await prisma.order.update({ where: { id: order.id }, data: { status: 'SHIPPING' } });
    expect(
      (
        await request(app)
          .patch(`/api/v1/staff/orders/${order.id}/shipping-info`)
          .set(auth(staffId))
          .send({ street: 'Không được đổi', reason: 'Test' })
      ).status,
    ).toBe(400);
  });
  it('updates ETA with a reason and sends the customer notification after commit', async () => {
    const order = await paidOrder({ hasOrderItem: true });
    const email = vi.spyOn(emailAdapter, 'sendEmail').mockResolvedValue(undefined);
    try {
      const result = await request(app)
        .post(`/api/v1/staff/orders/${order.id}/delay-eta`)
        .set(auth(staffId))
        .send({
          expectedEtaDate: '2027-01-10',
          expectedEtaText: '10/01/2027',
          reason: 'Nhà cung cấp giao chậm',
        });
      expect(result.status).toBe(200);
      expect(result.body.data.etaDelayReason).toBe('Nhà cung cấp giao chậm');
      expect(email).toHaveBeenCalledWith(
        'ORDER_ETA_DELAYED',
        `${suffix}@example.com`,
        expect.objectContaining({ orderCode: order.orderCode }),
      );
      expect(
        await prisma.auditLog.count({
          where: { actorId: staffId, entityId: order.id, action: 'ORDER_ETA_DELAY' },
        }),
      ).toBe(1);
    } finally {
      email.mockRestore();
    }
  });
  it('TC-14: STAFF edits MEMBER basics and addresses while role/points stay protected', async () => {
    const rejected = await request(app)
      .patch(`/api/v1/staff/customers/${memberId}`)
      .set(auth(staffId))
      .send({ availablePoints: 9999, reason: 'Sửa hộ' });
    expect(rejected.status).toBe(403);
    expect(rejected.body.error.code).toBe('STAFF_EDIT_FORBIDDEN_FIELD');
    expect(
      (
        await request(app)
          .patch(`/api/v1/staff/customers/${adminId}`)
          .set(auth(staffId))
          .send({ fullName: 'Không được sửa', reason: 'Test' })
      ).status,
    ).toBe(404);
    const basic = await request(app)
      .patch(`/api/v1/staff/customers/${memberId}`)
      .set(auth(staffId))
      .send({ fullName: 'Tên đã sửa', phone: '0909000001', reason: 'Khách xác nhận' });
    expect(basic.status).toBe(200);
    expect(basic.body.data.fullName).toBe('Tên đã sửa');
    expect(basic.body.data.passwordHash).toBeUndefined();
    for (let i = 0; i < 3; i++)
      await prisma.address.create({ data: { ...address, userId: memberId, street: `Đường ${i}` } });
    const full = await request(app)
      .patch(`/api/v1/staff/customers/${memberId}`)
      .set(auth(staffId))
      .send({ address, reason: 'Lưu địa chỉ mới' });
    expect(full.status).toBe(400);
    expect(full.body.error.code).toBe('ADDRESS_LIMIT_REACHED');
    const old = await prisma.address.findFirstOrThrow({ where: { userId: memberId } });
    const replace = await request(app)
      .patch(`/api/v1/staff/customers/${memberId}`)
      .set(auth(staffId))
      .send({ address: { ...address, replaceAddressId: old.id }, reason: 'Khách chọn thay thế' });
    expect(replace.status).toBe(200);
    expect(await prisma.address.count({ where: { userId: memberId } })).toBe(3);
    expect(
      await prisma.auditLog.count({
        where: { actorId: staffId, entityId: memberId, action: 'CUSTOMER_PROFILE_UPDATE' },
      }),
    ).toBe(2);
  });
  it('supports anonymous product-context chat both ways without exposing session credentials to STAFF', async () => {
    const session = await request(app)
      .post('/api/v1/support/live-chat/session')
      .send({ contextProductId: productId });
    expect(session.status).toBe(201);
    chatIds.push(session.body.data.conversationId);
    const token = session.body.data.guestSessionToken;
    const id = session.body.data.conversationId;
    expect(
      (
        await request(app)
          .post('/api/v1/support/live-chat/messages')
          .set('x-guest-chat-token', token)
          .send({ body: 'Hỏi bộ bài' })
      ).status,
    ).toBe(201);
    const inbox = await request(app)
      .get('/api/v1/staff/support/conversations?type=LIVE_CHAT')
      .set(auth(staffId));
    expect(inbox.status).toBe(200);
    const entry = inbox.body.data.find((item: { id: string }) => item.id === id);
    expect(entry.contextProductId).toBe(productId);
    expect(entry.guestSessionToken).toBeUndefined();
    const reply = await request(app)
      .post(`/api/v1/staff/support/conversations/${id}/messages`)
      .set(auth(staffId))
      .send({ body: 'Shop đã nhận tin' });
    expect(reply.status).toBe(201);
    expect(reply.body.data.senderType).toBe('STAFF');
    expect(
      (
        await request(app)
          .get('/api/v1/support/live-chat/messages')
          .set('x-guest-chat-token', token)
      ).body.data,
    ).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ body: 'Shop đã nhận tin', senderType: 'STAFF' }),
      ]),
    );
    expect(
      (
        await request(app)
          .post(`/api/v1/staff/support/conversations/${id}/messages`)
          .set(auth(adminId))
          .send({ body: 'Sai vai trò' })
      ).status,
    ).toBe(403);
  });
  it('checks ticket owner and retains the original 24h deadline after REFUNDED', async () => {
    const old = await paidOrder({
      status: 'REFUNDED',
      completedAt: new Date(Date.now() - 25 * 3600000),
    });
    const expired = await request(app)
      .post('/api/v1/support/tickets')
      .set(auth(memberId))
      .send({ orderCode: old.orderCode, subject: 'Hỗ trợ', body: 'Đã qua hạn' });
    expect(expired.status).toBe(400);
    expect(expired.body.error.code).toBe('TICKET_WINDOW_EXPIRED_24H');
    expect(
      (await request(app).get(`/api/v1/orders/${old.orderCode}`).set(auth(memberId))).body.data
        .isTicketWindowOpen,
    ).toBe(false);
    const current = await paidOrder();
    const created = await request(app)
      .post('/api/v1/support/tickets')
      .set(auth(memberId))
      .send({ orderCode: current.orderCode, subject: 'Hỗ trợ', body: 'Cần tư vấn' });
    expect(created.status).toBe(201);
    const code = created.body.data.ticketCode;
    expect(
      (await request(app).get(`/api/v1/support/tickets/${code}/messages`).set(auth(outsiderId)))
        .status,
    ).toBe(403);
    expect(
      (await request(app).get(`/api/v1/support/tickets/${code}/messages`).set(auth(memberId)))
        .status,
    ).toBe(200);
    const response = await request(app)
      .post(`/api/v1/staff/support/conversations/${created.body.data.id}/messages`)
      .set(auth(staffId))
      .send({ body: 'Shop đang xử lý' });
    expect(response.status).toBe(201);
    expect(
      (
        await request(app)
          .patch(`/api/v1/staff/support/conversations/${created.body.data.id}`)
          .set(auth(staffId))
          .send({ status: 'IN_PROGRESS' })
      ).status,
    ).toBe(200);
  });
  it('reports product net revenue separately from excess bank cash and excess-only refunds', async () => {
    const before = await request(app).get('/api/v1/admin/dashboard').set(auth(adminId));
    expect(before.status).toBe(200);
    const order = await paidOrder();
    await prisma.paymentTransaction.create({
      data: {
        orderId: order.id,
        sepayTxId: `metric-${suffix}`,
        amount: 100000,
        content: 'Overpayment',
        rawPayload: {},
        paidAt: new Date(),
      },
    });
    const paid = await request(app).get('/api/v1/admin/dashboard').set(auth(adminId));
    expect(paid.body.data.netRevenue - before.body.data.netRevenue).toBe(500000);
    expect(paid.body.data.netBankCash - before.body.data.netBankCash).toBe(600000);
    await prisma.refundRecord.create({
      data: {
        orderId: order.id,
        amount: 100000,
        refundReferenceId: `metric-excess-${suffix}`,
        reason: 'Excess only',
        createdById: adminId,
      },
    });
    const excess = await request(app).get('/api/v1/admin/dashboard').set(auth(adminId));
    expect(excess.body.data.netRevenue - before.body.data.netRevenue).toBe(500000);
    expect(excess.body.data.netBankCash - before.body.data.netBankCash).toBe(500000);
    await prisma.refundRecord.create({
      data: {
        orderId: order.id,
        amount: 50000,
        refundReferenceId: `metric-product-${suffix}`,
        reason: 'Product partial',
        createdById: adminId,
      },
    });
    const partial = await request(app).get('/api/v1/admin/dashboard').set(auth(adminId));
    expect(partial.body.data.netRevenue - before.body.data.netRevenue).toBe(450000);
  });
  it('keeps the ten-file Ticket limit across customer and STAFF replies without partial writes', async () => {
    const order = await paidOrder();
    const files = Array.from(
      { length: 5 },
      (_, i) => `https://res.cloudinary.com/demo/image/upload/ticket${i}.png`,
    );
    const created = await request(app).post('/api/v1/support/tickets').set(auth(memberId)).send({
      orderCode: order.orderCode,
      subject: 'Năm ảnh',
      body: 'Ảnh ban đầu',
      attachments: files,
    });
    expect(created.status).toBe(201);
    const id = created.body.data.id;
    const code = created.body.data.ticketCode;
    expect(
      (
        await request(app)
          .post(`/api/v1/staff/support/conversations/${id}/messages`)
          .set(auth(staffId))
          .send({ body: 'Next five', attachments: files })
      ).status,
    ).toBe(201);
    const before = await prisma.supportConversation.findUniqueOrThrow({ where: { id } });
    const auditBefore = await prisma.auditLog.count({ where: { entityId: id } });
    const staff = await request(app)
      .post(`/api/v1/staff/support/conversations/${id}/messages`)
      .set(auth(staffId))
      .send({ body: 'Ảnh thứ sáu', attachments: [files[0]] });
    expect(staff.status).toBe(400);
    expect(staff.body.error.code).toBe('ATTACHMENT_LIMIT_REACHED');
    const owner = await request(app)
      .post(`/api/v1/support/tickets/${code}/messages`)
      .set(auth(memberId))
      .send({ body: 'Ảnh thứ sáu', attachments: [files[0]] });
    expect(owner.status).toBe(400);
    expect(await prisma.supportMessage.count({ where: { conversationId: id } })).toBe(2);
    expect(await prisma.auditLog.count({ where: { entityId: id } })).toBe(auditBefore);
    expect(
      (await prisma.supportConversation.findUniqueOrThrow({ where: { id } })).lastMessageAt,
    ).toEqual(before.lastMessageAt);
  });
  it('allows only one of two concurrent tenth-file Ticket replies', async () => {
    const order = await paidOrder();
    const file = 'https://res.cloudinary.com/demo/image/upload/ticket.png';
    const created = await request(app)
      .post('/api/v1/support/tickets')
      .set(auth(memberId))
      .send({
        orderCode: order.orderCode,
        subject: 'Bốn ảnh',
        body: 'Ảnh ban đầu',
        attachments: Array(4).fill(file),
      });
    expect(created.status).toBe(201);
    expect(
      (
        await request(app)
          .post(`/api/v1/support/tickets/${created.body.data.ticketCode}/messages`)
          .set(auth(memberId))
          .send({ body: 'Next five', attachments: Array(5).fill(file) })
      ).status,
    ).toBe(201);
    const path = `/api/v1/support/tickets/${created.body.data.ticketCode}/messages`;
    const results = await Promise.all(
      [1, 2].map((i) =>
        request(app)
          .post(path)
          .set(auth(memberId))
          .send({ body: `Ảnh thêm ${i}`, attachments: [file] }),
      ),
    );
    expect(results.map((r) => r.status).sort()).toEqual([201, 400]);
    const messages = await prisma.supportMessage.findMany({
      where: { conversationId: created.body.data.id },
    });
    expect(messages).toHaveLength(3);
    expect(
      messages.reduce(
        (sum, message) =>
          sum + (Array.isArray(message.attachments) ? message.attachments.length : 0),
        0,
      ),
    ).toBe(10);
  });
  for (const endpoint of ['access', 'write', 'media'] as const)
    it(`bounds contact guesses on ticket ${endpoint} despite rotated Guest headers`, async () => {
      const order = await paidOrder();
      const created = await request(app)
        .post('/api/v1/support/tickets')
        .set(auth(memberId))
        .send({ orderCode: order.orderCode, subject: 'Hỗ trợ', body: 'Cần tư vấn' });
      expect(created.status).toBe(201);
      const code = created.body.data.ticketCode;
      const reset = () => {
        lookupRateLimit.resetKey('::ffff:127.0.0.1');
        lookupRateLimit.resetKey('127.0.0.1');
      };
      const attempt = () => {
        const header = { 'x-guest-chat-token': randomUUID() };
        if (endpoint === 'access')
          return request(app)
            .post(`/api/v1/support/tickets/${code}/access`)
            .set(header)
            .send({ contact: 'wrong@example.com' });
        if (endpoint === 'write')
          return request(app)
            .post(`/api/v1/support/tickets/${code}/messages`)
            .set(header)
            .send({ contact: 'wrong@example.com', body: 'Thử liên hệ' });
        return request(app).post('/api/v1/support/media/sign').set(header).send({
          conversationId: created.body.data.id,
          contact: 'wrong@example.com',
          mimeType: 'image/png',
          sizeBytes: 1000,
        });
      };
      reset();
      try {
        const expectedStatus = endpoint === 'access' ? 404 : 403;
        for (let i = 0; i < 10; i++) expect((await attempt()).status).toBe(expectedStatus);
        expect((await attempt()).status).toBe(429);
        // Owner authentication does not consume or depend on the contact-guess allowance.
        expect(
          (await request(app).get(`/api/v1/support/tickets/${code}/messages`).set(auth(memberId)))
            .status,
        ).toBe(200);
      } finally {
        reset();
      }
    });
  it('issues scoped guestTicketToken via headers, rejects query credentials, and revokes guest ticket access after order claim', async () => {
    const guestEmail = `guest-ticket-${randomUUID()}@example.com`;
    const order = await prisma.order.create({
      data: {
        orderCode: `WW${Date.now()}${randomUUID().replace(/-/g, '').slice(0, 8).toUpperCase()}`,
        customerName: 'Guest Ticket',
        customerPhone: '0909888777',
        customerEmail: guestEmail,
        province: 'TP.HCM',
        district: 'Q1',
        ward: 'P1',
        street: '100 Le Loi',
        subtotal: 500000,
        finalAmount: 500000,
        shippingMethod: 'SPX_STANDARD',
        status: 'COMPLETED',
        paymentStatus: 'PAID',
        expiresAt: new Date(Date.now() - 71 * 3600_000),
        completedAt: new Date(Date.now() - 2 * 3600_000),
        createdAt: new Date(Date.now() - 72 * 3600_000),
      },
    });
    const created = await request(app).post('/api/v1/support/tickets').send({
      orderCode: order.orderCode,
      contact: guestEmail,
      subject: 'Unbox 24h',
      body: 'Cần hỗ trợ đơn sau 72h đặt hàng',
    });
    expect(created.status).toBe(201);
    const code = created.body.data.ticketCode as string;
    const ticketToken = created.body.data.guestTicketToken as string;
    expect(ticketToken).toBeTruthy();
    // Query-string credentials must never authorize GET ticket messages.
    expect(
      (
        await request(app)
          .get(`/api/v1/support/tickets/${code}/messages`)
          .query({ contact: guestEmail })
      ).status,
    ).toBe(403);
    // Scoped guestTicketToken via header works for reading and replying.
    expect(
      (
        await request(app)
          .get(`/api/v1/support/tickets/${code}/messages`)
          .set('x-guest-ticket-token', ticketToken)
      ).status,
    ).toBe(200);
    expect(
      (
        await request(app)
          .post(`/api/v1/support/tickets/${code}/messages`)
          .set('x-guest-ticket-token', ticketToken)
          .send({ body: 'Bổ sung thông tin' })
      ).status,
    ).toBe(201);
    // POST /access re-issues a fresh guestTicketToken from POST body contact.
    const refreshed = await request(app)
      .post(`/api/v1/support/tickets/${code}/access`)
      .send({ contact: guestEmail });
    expect(refreshed.status).toBe(200);
    expect(refreshed.body.data.guestTicketToken).toBeTruthy();
    // Once the order is claimed by a Member, guest tokens/contact are revoked.
    await prisma.order.update({ where: { id: order.id }, data: { userId: memberId } });
    expect(
      (
        await request(app)
          .get(`/api/v1/support/tickets/${code}/messages`)
          .set('x-guest-ticket-token', refreshed.body.data.guestTicketToken)
      ).status,
    ).toBe(403);
    expect(
      (
        await request(app)
          .post(`/api/v1/support/tickets/${code}/access`)
          .send({ contact: guestEmail })
      ).status,
    ).toBe(404);
  });
  it('reports integer revenue above the per-order PostgreSQL Int range', async () => {
    const baseline = await request(app).get('/api/v1/admin/dashboard').set(auth(adminId));
    for (let i = 0; i < 2; i++) {
      const order = await paidOrder();
      await prisma.order.update({
        where: { id: order.id },
        data: { subtotal: 1500000000, finalAmount: 1500000000 },
      });
      await prisma.paymentTransaction.updateMany({
        where: { orderId: order.id },
        data: { amount: 1500000000 },
      });
    }
    const result = await request(app).get('/api/v1/admin/dashboard').set(auth(adminId));
    expect(result.status).toBe(200);
    expect(result.body.data.netRevenue - baseline.body.data.netRevenue).toBe(3000000000);
    expect(Number.isSafeInteger(result.body.data.netRevenue)).toBe(true);
  });
  it('separates guest and member live chat conversations with Messenger inbox metadata and search', async () => {
    const guestEmail = `guest-box-${suffix}@example.com`;
    const guestSession = await request(app)
      .post('/api/v1/support/live-chat/session')
      .send({ contextProductId: productId, guestContact: guestEmail });
    expect(guestSession.status).toBe(201);
    const guestToken = guestSession.body.data.guestSessionToken;
    expect(
      (
        await request(app)
          .post('/api/v1/support/live-chat/messages')
          .set('x-guest-chat-token', guestToken)
          .send({ body: 'Khách hỏi bộ bài' })
      ).status,
    ).toBe(201);

    const memberSession = await request(app)
      .post('/api/v1/support/live-chat/session')
      .set(auth(memberId))
      .send({});
    expect(memberSession.status).toBe(201);
    expect(
      (
        await request(app)
          .post('/api/v1/support/live-chat/messages')
          .set(auth(memberId))
          .send({ body: 'Member hỏi đơn' })
      ).status,
    ).toBe(201);

    const inbox = await request(app)
      .get('/api/v1/staff/support/conversations')
      .set(auth(staffId))
      .query({ type: 'LIVE_CHAT', limit: 50 });
    expect(inbox.status).toBe(200);
    const guestBox = inbox.body.data.find(
      (c: { id: string }) => c.id === guestSession.body.data.conversationId,
    );
    const memberBox = inbox.body.data.find(
      (c: { id: string }) => c.id === memberSession.body.data.conversationId,
    );
    expect(guestBox.participantType).toBe('GUEST');
    expect(guestBox.displayName).toBe(guestEmail);
    expect(guestBox.lastMessage.body).toBe('Khách hỏi bộ bài');
    expect(guestBox.contextProduct.id).toBe(productId);
    expect(memberBox.participantType).toBe('MEMBER');
    expect(memberBox.customer.id).toBe(memberId);
    expect(memberBox.lastMessage.body).toBe('Member hỏi đơn');

    const searched = await request(app)
      .get('/api/v1/staff/support/conversations')
      .set(auth(staffId))
      .query({ type: 'LIVE_CHAT', q: guestEmail });
    expect(searched.status).toBe(200);
    expect(searched.body.data.map((c: { id: string }) => c.id)).toEqual([
      guestSession.body.data.conversationId,
    ]);
  });
  it('allows STAFF to search and view products with pricing and specs (read-only)', async () => {
    const sku = `STAFF-SKU-${suffix}`;
    await prisma.productVariant.create({
      data: {
        productId,
        sku,
        slug: `staff-v-${suffix}`,
        nameVi: 'Bản Staff xem',
        price: 750000,
        salePrice: 690000,
        saleStartAt: new Date(Date.now() - 3600000),
        saleEndAt: new Date(Date.now() + 3600000),
        stockQuantity: 5,
        cardCount: 78,
        paperGsm: '350gsm',
      },
    });
    const list = await request(app)
      .get('/api/v1/staff/products')
      .set(auth(staffId))
      .query({ q: sku, limit: 5, isPublished: 'true' });
    expect(list.status).toBe(200);
    expect(list.body.data).toHaveLength(1);
    const variant = list.body.data[0].variants.find((v: { sku: string }) => v.sku === sku);
    expect(variant.price).toBe(750000);
    expect(variant.effectivePrice).toBe(690000);
    expect(variant.isOnSale).toBe(true);

    const unpublished = await request(app)
      .get('/api/v1/staff/products')
      .set(auth(staffId))
      .query({ q: sku, isPublished: 'false' });
    expect(unpublished.status).toBe(200);
    expect(unpublished.body.data).toHaveLength(0);

    const detail = await request(app).get(`/api/v1/staff/products/${productId}`).set(auth(staffId));
    expect(detail.status).toBe(200);
    const detailVariant = detail.body.data.variants.find((v: { sku: string }) => v.sku === sku);
    expect(detailVariant.cardCount).toBe(78);
    expect(detailVariant.paperGsm).toBe('350gsm');
    expect((await request(app).get('/api/v1/staff/products').set(auth(memberId))).status).toBe(403);
  });
});
