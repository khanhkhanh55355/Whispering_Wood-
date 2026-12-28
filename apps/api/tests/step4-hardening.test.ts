import { cleanupAuditLogs } from './helpers/audit-cleanup';
import { randomUUID } from 'node:crypto';
import { deflateRawSync } from 'node:zlib';
import express from 'express';
import request from 'supertest';
import { beforeAll, afterAll, afterEach, describe, it, expect, vi } from 'vitest';
import type { User, ProductVariant, OrderStatus } from '@prisma/client';
import { prisma } from '../src/lib/prisma';
import { env } from '../src/config/env';
import * as support from '../src/services/support.service';
import * as catalog from '../src/services/catalog.service';
import { importInventory, adjustInventory } from '../src/services/inventory.service';
import { patchCart } from '../src/services/cart.service';
import { refundOrder } from '../src/services/sepay.service';
import { purgeScheduledAccountDeletions } from '../src/jobs/purge-deleted-accounts.job';
import * as media from '../src/integrations/cloudinary.adapter';
import * as mail from '../src/integrations/resend.adapter';
import { cloudinaryUrl } from '../src/validators/catalog.schema';
import { mediaSignSchema } from '../src/validators/support.schema';
import { validateXlsxArchive, buildSpreadsheet, parseSpreadsheet } from '../src/lib/excel';
import {
  mediaSignRateLimit,
  chatRateLimit,
  previewRateLimit,
} from '../src/middlewares/rateLimit.middleware';
import { createApp } from '../src/app';

const suffix = randomUUID();
let member: User, admin: User, productId: string;
let variants: ProductVariant[];
const conversations: string[] = [],
  orders: string[] = [];
const savedEnv = { ...env };
const files = (n: number) =>
  Array.from(
    { length: n },
    (_, i) => `https://res.cloudinary.com/demo/image/upload/whispering/tickets/${suffix}/${i}.png`,
  );
async function conversation(type: 'LIVE_CHAT' | 'ORDER_TICKET' = 'LIVE_CHAT', attachments = 0) {
  const c = await prisma.supportConversation.create({
    data: {
      type,
      userId: member.id,
      ...(type === 'ORDER_TICKET' ? { ticketCode: randomUUID(), orderId: (await order()).id } : {}),
      messages: {
        create: { senderType: 'CUSTOMER', body: 'Evidence', attachments: files(attachments) },
      },
    },
  });
  conversations.push(c.id);
  return c;
}
async function order(
  status: OrderStatus = 'COMPLETED',
  variant = variants[0]!,
  quantity = 1,
  mode: 'IN_STOCK' | 'ORDER' = 'IN_STOCK',
) {
  const o = await prisma.order.create({
    data: {
      userId: member.id,
      orderCode: `WW${Date.now()}${randomUUID().slice(0, 8).toUpperCase()}`,
      customerName: 'Step4',
      customerEmail: member.email,
      customerPhone: '0901234567',
      province: 'HCM',
      district: '1',
      ward: '1',
      street: '1',
      shippingMethod: 'SPX_STANDARD',
      status,
      paymentStatus: status === 'PENDING_PAYMENT' ? 'UNPAID' : 'PAID',
      subtotal: 100000,
      finalAmount: 100000,
      expiresAt: new Date(Date.now() + 3600000),
      completedAt: status === 'COMPLETED' ? new Date() : null,
      items: {
        create: {
          variantId: variant.id,
          quantity,
          unitPrice: 100000,
          productTitle: 'Step4',
          variantName: 'standard',
          stockModeAtBuy: mode,
        },
      },
    },
  });
  orders.push(o.id);
  return o;
}
beforeAll(async () => {
  member = await prisma.user.create({
    data: { email: `step4-${suffix}@example.com`, fullName: 'Step4', emailVerifiedAt: new Date() },
  });
  admin = await prisma.user.create({
    data: { email: `step4-admin-${suffix}@example.com`, fullName: 'Admin', role: 'ADMIN' },
  });
  const cat = await prisma.category.upsert({
    where: { code: 'TAROT' },
    create: { code: 'TAROT', slug: 'tarot' },
    update: {},
  });
  const p = await prisma.product.create({
    data: {
      categoryId: cat.id,
      slug: `step4-${suffix}`,
      titleVi: 'Step4',
      titleEn: 'Step4',
      isPublished: true,
      variants: {
        create: Array.from({ length: 25 }, (_, i) => ({
          sku: `step4-${suffix}-${i}`,
          slug: `v${i}`,
          nameVi: 'Standard',
          price: 100000,
          stockQuantity: 0,
        })),
      },
    },
    include: { variants: true },
  });
  productId = p.id;
  variants = p.variants;
});
afterEach(async () => {
  await catalog.drainBackInStockQueue();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  Object.assign(env, savedEnv);
});
afterAll(async () => {
  await catalog.drainBackInStockQueue();
  await prisma.supportConversation.deleteMany({
    where: { OR: [{ id: { in: conversations } }, { orderId: { in: orders } }] },
  });
  await prisma.refundRecord.deleteMany({ where: { orderId: { in: orders } } });
  await prisma.paymentTransaction.deleteMany({ where: { orderId: { in: orders } } });
  await prisma.order.deleteMany({ where: { id: { in: orders } } });
  await cleanupAuditLogs({ actorId: { in: [member.id, admin.id] } });
  await prisma.inventoryLog.deleteMany({ where: { variantId: { in: variants.map((v) => v.id) } } });
  await prisma.combo.deleteMany({ where: { slug: `step4-${suffix}` } });
  await prisma.product.delete({ where: { id: productId } });
  await prisma.cloudinaryEvidence.deleteMany({
    where: {
      OR: [suffix, member.id, ...conversations].map((id) => ({ assetKey: { contains: id } })),
    },
  });
  await prisma.user.deleteMany({ where: { id: { in: [member.id, admin.id] } } });
});

describe('Step4 support identity and atomic quotas', () => {
  it('does not query orders for unverified LIVE_CHAT contact', async () => {
    const c = await prisma.supportConversation.create({
      data: { type: 'LIVE_CHAT', guestContact: member.email },
    });
    conversations.push(c.id);
    const original = prisma.order.findMany;
    const spy = vi.fn();
    prisma.order.findMany = spy;
    try {
      expect(await support.conversationContext(c.id)).toMatchObject({
        isIdentityVerified: false,
        totalOrders: 0,
        totalSpent: 0,
        recentOrders: [],
      });
      expect(spy).not.toHaveBeenCalled();
    } finally {
      prisma.order.findMany = original;
    }
  });
  it('verified Guest ticket context is scoped to its order, even when contact matches other orders', async () => {
    const a = await order('PENDING_PAYMENT');
    await prisma.order.update({ where: { id: a.id }, data: { userId: null } });
    await order('PENDING_PAYMENT');
    const ticket = await support.createTicket({
      orderCode: a.orderCode,
      contact: a.customerPhone,
      subject: 'Help',
      body: 'Help',
    });
    const context = await support.conversationContext(ticket.id);
    expect(context.isIdentityVerified).toBe(true);
    expect(context.totalOrders).toBe(1);
    expect(context.recentOrders[0]!.id).toBe(a.id);
  });
  it('allows PENDING_PAYMENT, serializes one open Ticket and enforces three lifetime Tickets', async () => {
    const a = await order('PENDING_PAYMENT');
    const input = { orderCode: a.orderCode, subject: 'Help', body: 'Help' };
    const results = await Promise.allSettled([
      support.createTicket(input, member),
      support.createTicket(input, member),
    ]);
    expect(results.filter((r) => r.status === 'fulfilled')).toHaveLength(1);
    expect(results.find((r) => r.status === 'rejected')).toMatchObject({
      reason: { statusCode: 409, code: 'TICKET_LIMIT_REACHED' },
    });
    for (let i = 0; i < 2; i++) {
      await prisma.supportConversation.updateMany({
        where: { orderId: a.id },
        data: { status: 'CLOSED' },
      });
      await support.createTicket(input, member);
    }
    await prisma.supportConversation.updateMany({
      where: { orderId: a.id },
      data: { status: 'CLOSED' },
    });
    await expect(support.createTicket(input, member)).rejects.toMatchObject({
      code: 'TICKET_LIMIT_REACHED',
    });
  });
  it.each([
    ['ORDER_TICKET', 9, 10],
    ['LIVE_CHAT', 14, 15],
  ] as const)('serializes attachment quota for %s', async (type, used, limit) => {
    const c = await conversation(type, used);
    const result = await Promise.allSettled([
      support.reply(c.id, { body: 'A', attachments: files(1) }, admin),
      support.reply(c.id, { body: 'B', attachments: files(1) }, admin),
    ]);
    expect(result.filter((r) => r.status === 'fulfilled')).toHaveLength(1);
    expect(result.find((r) => r.status === 'rejected')).toMatchObject({
      reason: { code: 'ATTACHMENT_LIMIT_REACHED' },
    });
    const m = await prisma.supportMessage.findMany({ where: { conversationId: c.id } });
    expect(
      m.reduce((n, m) => n + (Array.isArray(m.attachments) ? m.attachments.length : 0), 0),
    ).toBe(limit);
  });
  it('locks signature quota, counts stored attachments and expires reservations at 15 minutes', async () => {
    Object.assign(env, {
      CLOUDINARY_CLOUD_NAME: 'demo',
      CLOUDINARY_API_KEY: 'key',
      CLOUDINARY_API_SECRET: 'secret',
    });
    const c = await conversation('ORDER_TICKET', 9);
    const input = {
      purpose: 'ticket' as const,
      conversationId: c.id,
      mimeType: 'image/png' as const,
      sizeBytes: 100,
    };
    const result = await Promise.allSettled(
      Array.from({ length: 5 }, () => support.mediaSignature(input, member)),
    );
    expect(result.filter((r) => r.status === 'fulfilled')).toHaveLength(1);
    const accepted = result.find((r) => r.status === 'fulfilled')!;
    if (accepted.status !== 'fulfilled') throw new Error('No signature');
    expect(accepted.value.params.tags).toBe('pending_upload');
    await prisma.supportConversation.update({
      where: { id: c.id },
      data: { pendingMediaSignatures: [{ publicId: 'old', expiresAt: Date.now() - 1 }] },
    });
    await expect(support.mediaSignature(input, member)).resolves.toBeDefined();
    await prisma.supportConversation.update({ where: { id: c.id }, data: { status: 'CLOSED' } });
    await expect(support.mediaSignature(input, member)).rejects.toMatchObject({
      code: 'CONVERSATION_CLOSED',
    });
  });
  it('consumes reservation when matching media is persisted instead of double counting', async () => {
    Object.assign(env, {
      CLOUDINARY_CLOUD_NAME: 'demo',
      CLOUDINARY_API_KEY: 'key',
      CLOUDINARY_API_SECRET: 'secret',
    });
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue({ ok: true, json: async () => ({}) }));
    const c = await conversation('ORDER_TICKET', 8);
    const input = {
      purpose: 'ticket' as const,
      conversationId: c.id,
      mimeType: 'image/png' as const,
      sizeBytes: 100,
    };
    const sign = await support.mediaSignature(input, member);
    await support.reply(
      c.id,
      {
        body: 'Uploaded',
        attachments: [
          `https://res.cloudinary.com/demo/image/upload/${sign.params.folder}/${sign.params.public_id}.png`,
        ],
      },
      admin,
    );
    await expect(support.mediaSignature(input, member)).resolves.toBeDefined();
    await new Promise((resolve) => setImmediate(resolve));
    expect(vi.mocked(fetch)).toHaveBeenCalledWith(
      expect.stringContaining('/image/tags'),
      expect.objectContaining({ method: 'POST' }),
    );
    const call = vi.mocked(fetch).mock.calls.find((c) => String(c[0]).includes('/image/tags'))!;
    expect(String(call[1]?.body)).toContain('command=remove');
    expect(String(call[1]?.body)).toContain('tag=pending_upload');
  });
  it('LIVE_CHAT limits signatures at 15 and rejects unauthorized conversation signing', async () => {
    Object.assign(env, {
      CLOUDINARY_CLOUD_NAME: 'demo',
      CLOUDINARY_API_KEY: 'key',
      CLOUDINARY_API_SECRET: 'secret',
    });
    const c = await conversation('LIVE_CHAT', 14);
    const input = {
      purpose: 'ticket' as const,
      conversationId: c.id,
      mimeType: 'video/mp4' as const,
      sizeBytes: 100,
    };
    await support.mediaSignature(input, member);
    await expect(support.mediaSignature(input, member)).rejects.toMatchObject({
      code: 'ATTACHMENT_LIMIT_REACHED',
    });
    await expect(support.mediaSignature(input, undefined, randomUUID())).rejects.toBeDefined();
  });
  it('cart validation is protected by previewRateLimit', async () => {
    previewRateLimit.resetKey('::ffff:127.0.0.1');
    const app = createApp();
    for (let i = 0; i < 60; i++)
      expect((await request(app).post('/api/v1/cart/validate').send({})).status).toBe(400);
    expect((await request(app).post('/api/v1/cart/validate').send({})).status).toBe(429);
    previewRateLimit.resetKey('::ffff:127.0.0.1');
  });
  it('media IP limiter cannot be bypassed by rotating Guest header', async () => {
    const app = express();
    app.post('/sign', mediaSignRateLimit, (_q, r) => r.sendStatus(200));
    mediaSignRateLimit.resetKey('::ffff:127.0.0.1');
    for (let i = 0; i < 15; i++)
      expect(
        (await request(app).post('/sign').set('x-guest-chat-token', randomUUID())).status,
      ).toBe(200);
    expect((await request(app).post('/sign').set('x-guest-chat-token', randomUUID())).status).toBe(
      429,
    );
    mediaSignRateLimit.resetKey('::ffff:127.0.0.1');
  });
  it('Ticket messages use chatRateLimit', async () => {
    const app = createApp();
    const key = '::ffff:127.0.0.1:guest';
    chatRateLimit.resetKey(key);
    for (let i = 0; i < 20; i++)
      await request(app)
        .post(`/api/v1/support/tickets/${randomUUID()}/messages`)
        .send({ body: 'Hi' });
    expect(
      (
        await request(app)
          .post(`/api/v1/support/tickets/${randomUUID()}/messages`)
          .send({ body: 'Hi' })
      ).status,
    ).toBe(429);
    chatRateLimit.resetKey(key);
  });
  it('only purges empty LIVE_CHAT older than 7 days', async () => {
    const old = new Date(Date.now() - 8 * 86400000);
    const a = await prisma.supportConversation.create({
      data: { type: 'LIVE_CHAT', createdAt: old },
    });
    const b = await conversation();
    await prisma.supportConversation.update({ where: { id: b.id }, data: { createdAt: old } });
    const c = await prisma.supportConversation.create({
      data: { type: 'ORDER_TICKET', createdAt: old },
    });
    conversations.push(c.id);
    const d = await prisma.supportConversation.create({ data: { type: 'LIVE_CHAT' } });
    conversations.push(d.id);
    await purgeScheduledAccountDeletions();
    expect(await prisma.supportConversation.findUnique({ where: { id: a.id } })).toBeNull();
    expect(
      await prisma.supportConversation.count({ where: { id: { in: [b.id, c.id, d.id] } } }),
    ).toBe(3);
  });
});

describe('Step4 media validation and safe cleanup', () => {
  it.each([
    'other/image/upload/a.png',
    'demo/raw/upload/a.png',
    'demo/image/private/a.png',
    'demo/../demo/image/upload/a.png',
    'demo/image/upload/%2e%2e/a.png',
    'demo/image/upload/a.svg',
  ])('rejects unsafe Cloudinary path %s', (path) => {
    env.CLOUDINARY_CLOUD_NAME = 'demo';
    expect(cloudinaryUrl.safeParse(`https://res.cloudinary.com/${path}`).success).toBe(false);
  });
  it('accepts owned image/video URLs and MIME boundaries', () => {
    env.CLOUDINARY_CLOUD_NAME = 'demo';
    for (const kind of ['image', 'video'])
      expect(
        cloudinaryUrl.safeParse(
          `https://res.cloudinary.com/demo/${kind}/upload/v1/file.${kind === 'image' ? 'png' : 'mp4'}`,
        ).success,
      ).toBe(true);
    for (const [mime, limit] of [
      ['image/png', 10],
      ['video/mp4', 50],
    ] as const) {
      expect(
        mediaSignSchema.safeParse({ mimeType: mime, sizeBytes: limit * 1024 * 1024 }).success,
      ).toBe(true);
      expect(
        mediaSignSchema.safeParse({ mimeType: mime, sizeBytes: limit * 1024 * 1024 + 1 }).success,
      ).toBe(false);
    }
  });
  it('deletes only old tagged unreferenced assets, preserving hidden reviews and message evidence across pages', async () => {
    Object.assign(env, {
      CLOUDINARY_CLOUD_NAME: 'demo',
      CLOUDINARY_API_KEY: 'key',
      CLOUDINARY_API_SECRET: 'secret',
    });
    const id = (s: string) => `whispering/tickets/${suffix}/${s}`;
    const c = await conversation();
    await prisma.supportMessage.create({
      data: {
        conversationId: c.id,
        senderType: 'CUSTOMER',
        body: 'Proof',
        attachments: [
          `https://res.cloudinary.com/demo/image/upload/c_scale,w_100/v123/${id('message')}.png`,
        ],
      },
    });
    const r = await prisma.review.create({
      data: {
        userId: member.id,
        productId,
        rating: 5,
        comment: 'Proof',
        authorName: 'Member',
        isVisible: false,
        mediaUrls: [`https://res.cloudinary.com/demo/image/upload/${id('review')}.png`],
      },
    });
    const asset = (s: string, tags = ['pending_upload'], hours = 25) => ({
      public_id: id(s),
      created_at: new Date(Date.now() - hours * 3600000).toISOString(),
      tags,
    });
    const fetcher = vi.fn(async (url: string, init?: RequestInit) => ({
      ok: true,
      json: async () =>
        init?.method === 'DELETE'
          ? { deleted: {} }
          : url.includes('/video/')
            ? { resources: [] }
            : url.includes('next_cursor')
              ? { resources: [asset('orphan2')] }
              : {
                  resources: [
                    asset('message'),
                    asset('review'),
                    asset('orphan'),
                    asset('untagged', []),
                    asset('young', ['pending_upload'], 23),
                  ],
                  next_cursor: 'page2',
                },
    }));
    vi.stubGlobal('fetch', fetcher);
    expect(await media.cleanupPendingCloudinaryAssets()).toBe(2);
    const deletions = fetcher.mock.calls
      .filter((c) => c[1]?.method === 'DELETE')
      .map((c) => String(c[1]?.body));
    expect(deletions).toHaveLength(2);
    expect(deletions.join()).toContain('orphan');
    expect(deletions.join()).not.toMatch(/message|review|young|untagged/);
    await prisma.review.delete({ where: { id: r.id } });
    await prisma.supportMessage.deleteMany({ where: { conversationId: c.id } });
    fetcher.mockImplementation(async (url: string, init?: RequestInit) => ({
      ok: true,
      json: async () =>
        init?.method === 'DELETE'
          ? { deleted: {} }
          : url.includes('/video/')
            ? { resources: [] }
            : { resources: [asset('message'), asset('review')] },
    }));
    expect(await media.cleanupPendingCloudinaryAssets()).toBe(0);
  });
});

describe('Step4 review eligibility and refund', () => {
  it('rejects nonbuyers and concurrent duplicate review, also blocks review signing after posting', async () => {
    await expect(
      catalog.createReview(admin, productId, { rating: 1, comment: 'No purchase' }),
    ).rejects.toMatchObject({ statusCode: 403, code: 'REVIEW_PURCHASE_REQUIRED' });
    await order();
    const results = await Promise.allSettled([
      catalog.createReview(member, productId, { rating: 5, comment: 'Good' }),
      catalog.createReview(member, productId, { rating: 4, comment: 'Again' }),
    ]);
    expect(results.filter((r) => r.status === 'fulfilled')).toHaveLength(1);
    expect(results.find((r) => r.status === 'rejected')).toMatchObject({
      reason: { statusCode: 409, code: 'REVIEW_ALREADY_EXISTS' },
    });
    await expect(
      support.mediaSignature(
        { purpose: 'review', productId, mimeType: 'image/png', sizeBytes: 100 },
        member,
      ),
    ).rejects.toMatchObject({ code: 'REVIEW_ALREADY_EXISTS' });
  });
  it('keeps review while another completed purchase exists; partial refund keeps it; full final refund hides it and updates rating', async () => {
    await prisma.order.updateMany({
      where: { id: { in: orders } },
      data: { status: 'REFUNDED', paymentStatus: 'REFUNDED' },
    });
    const a = await order(),
      b = await order();
    for (const o of [a, b])
      await prisma.paymentTransaction.create({
        data: {
          orderId: o.id,
          sepayTxId: randomUUID(),
          amount: 100000,
          content: o.orderCode,
          paidAt: new Date(),
          rawPayload: {},
        },
      });
    await refundOrder(admin, a.id, 100000, randomUUID(), 'Full');
    expect(
      await prisma.review.findFirst({ where: { userId: member.id, productId } }),
    ).toMatchObject({ isVisible: true, isVerified: true });
    await refundOrder(admin, b.id, 10000, randomUUID(), 'Partial');
    expect(
      await prisma.review.findFirst({ where: { userId: member.id, productId } }),
    ).toMatchObject({ isVisible: true });
    await refundOrder(admin, b.id, 90000, randomUUID(), 'Rest');
    expect(
      await prisma.review.findFirst({ where: { userId: member.id, productId } }),
    ).toMatchObject({ isVisible: false, isVerified: false });
    const rating = await prisma.product.findUniqueOrThrow({ where: { id: productId } });
    expect(rating.ratingCount).toBe(0);
    expect(Number(rating.ratingAvg)).toBe(0);
    await expect(
      catalog.createReview(member, productId, { rating: 5, comment: 'Refunded' }),
    ).rejects.toMatchObject({ code: 'REVIEW_PURCHASE_REQUIRED' });
  });
});

describe('Step4 restock and Excel', () => {
  it('caps 20 waiting subscriptions per email under concurrent requests and allows idempotent resubscribe', async () => {
    const results = await Promise.allSettled(
      variants.map((v) => catalog.subscribeBackInStock(v.id, member.email, 'vi')),
    );
    expect(results.filter((r) => r.status === 'fulfilled')).toHaveLength(20);
    expect(results.filter((r) => r.status === 'rejected')).toHaveLength(5);
    const sub = await prisma.backInStockSubscription.findFirstOrThrow({
      where: { email: member.email },
    });
    await expect(
      catalog.subscribeBackInStock(sub.variantId, member.email.toUpperCase(), 'en'),
    ).resolves.toMatchObject({ id: sub.id });
  });
  it('requires Turnstile for Guest back-in-stock', async () => {
    env.TURNSTILE_SECRET_KEY = 'test-secret';
    const response = await request(createApp())
      .post(`/api/v1/products/variants/${variants[0]!.id}/back-in-stock`)
      .send({ email: 'guest@example.com' });
    expect(response.status).toBe(403);
    expect(response.body.error.code).toBe('TURNSTILE_REQUIRED');
  });
  it('uses WAITING_RESTOCK non-IN_STOCK quantity to gate emails, returns it in adjust/import, and sends outside HTTP work', async () => {
    const v = variants[0]!;
    await prisma.productVariant.update({ where: { id: v.id }, data: { stockQuantity: 0 } });
    await order('WAITING_RESTOCK', v, 3, 'ORDER');
    await order('WAITING_RESTOCK', v, 100, 'IN_STOCK');
    await order('PAID', v, 100, 'ORDER');
    await prisma.backInStockSubscription.upsert({
      where: { variantId_email: { variantId: v.id, email: admin.email } },
      create: { variantId: v.id, email: admin.email },
      update: { notifiedAt: null },
    });
    const send = vi.spyOn(mail.resendEmailProvider, 'send').mockResolvedValue();
    const adjusted = await adjustInventory(admin, v.id, 3, 'Restock');
    expect(adjusted.waitingRestockQty).toBe(3);
    await catalog.drainBackInStockQueue();
    expect(send).not.toHaveBeenCalled();
    let release!: () => void;
    const held = new Promise<void>((r) => {
      release = r;
    });
    send.mockImplementation(async () => held);
    const result = await adjustInventory(admin, v.id, 1, 'Surplus');
    expect(result.stockQuantity).toBe(4);
    release();
    await catalog.drainBackInStockQueue();
    expect(send).toHaveBeenCalled();
    const csv = Buffer.from(`sku,stockDelta\n${v.sku},2\n`);
    const preview = await importInventory(admin, csv, 'csv', true);
    expect(preview.changes[0]!.waitingRestockQty).toBe(3);
    expect(preview.changes[0]!.afterStock).toBe(6);
    await prisma.productVariant.update({ where: { id: v.id }, data: { stockQuantity: 5 } });
    await expect(
      importInventory(admin, csv, 'csv', false, preview.dryRunSnapshotHash),
    ).rejects.toMatchObject({ statusCode: 409, code: 'INVENTORY_CHANGED_SINCE_DRY_RUN' });
    const fresh = await importInventory(admin, csv, 'csv', true);
    await importInventory(admin, csv, 'csv', false, fresh.dryRunSnapshotHash);
    expect(
      (await prisma.productVariant.findUniqueOrThrow({ where: { id: v.id } })).stockQuantity,
    ).toBe(7);
  });
  it('limits background send concurrency to five globally and restores pending subscribers on failure', async () => {
    const targets = variants.slice(10, 20);
    await prisma.productVariant.updateMany({
      where: { id: { in: targets.map((v) => v.id) } },
      data: { stockQuantity: 10 },
    });
    for (const v of targets)
      await prisma.backInStockSubscription.upsert({
        where: { variantId_email: { variantId: v.id, email: admin.email } },
        create: { variantId: v.id, email: admin.email },
        update: { notifiedAt: null },
      });
    let active = 0,
      max = 0;
    vi.spyOn(mail.resendEmailProvider, 'send').mockImplementation(async () => {
      active++;
      max = Math.max(active, max);
      await new Promise((r) => setTimeout(r, 5));
      active--;
      throw new Error('provider down');
    });
    catalog.enqueueBackInStock(targets.map((v) => v.id));
    await catalog.drainBackInStockQueue();
    expect(max).toBeLessThanOrEqual(5);
    expect(max).toBeGreaterThan(1);
    expect(
      await prisma.backInStockSubscription.count({
        where: {
          variantId: { in: targets.map((v) => v.id) },
          email: admin.email,
          notifiedAt: null,
        },
      }),
    ).toBe(10);
  });
  it('persists a VN daily circuit breaker atomically, rolls day over and never blocks transactional templates', async () => {
    env.BACK_IN_STOCK_DAILY_LIMIT = 3;
    env.RESEND_API_KEY = 'test';
    const now = new Date('2041-01-01T16:59:00Z');
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(now);
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue({ ok: true }));
    try {
      await prisma.emailDailyQuota.deleteMany({
        where: { day: { in: ['2041-01-01', '2041-01-02'] } },
      });
      const results = await Promise.allSettled(
        Array.from({ length: 8 }, () => mail.sendEmail('BACK_IN_STOCK', member.email, {})),
      );
      expect(results.filter((r) => r.status === 'fulfilled')).toHaveLength(3);
      expect(
        await prisma.emailDailyQuota.findUnique({ where: { day: '2041-01-01' } }),
      ).toMatchObject({ count: 3 });
      for (const t of ['ORDER_PAID', 'AUTH_RESET', 'ORDER_SHIPPED'] as const)
        await expect(mail.sendEmail(t, member.email, {})).resolves.toBeUndefined();
      vi.setSystemTime(new Date('2041-01-01T17:01:00Z'));
      await expect(mail.sendEmail('BACK_IN_STOCK', member.email, {})).resolves.toBeUndefined();
    } finally {
      vi.useRealTimers();
      await prisma.emailDailyQuota.deleteMany({
        where: { day: { in: ['2041-01-01', '2041-01-02'] } },
      });
    }
  });
  it('requires snapshot for absolute commits and accepts an unchanged dry-run', async () => {
    const v = variants[24]!,
      csv = Buffer.from(`sku,stockQuantity\n${v.sku},3\n`);
    const preview = await importInventory(admin, csv, 'csv', true);
    expect(preview.dryRunSnapshotHash).toMatch(/^[a-f0-9]{64}$/);
    await expect(importInventory(admin, csv, 'csv', false)).rejects.toMatchObject({
      code: 'INVENTORY_CHANGED_SINCE_DRY_RUN',
    });
    await importInventory(admin, csv, 'csv', false, preview.dryRunSnapshotHash);
    await expect(
      importInventory(admin, csv, 'csv', false, preview.dryRunSnapshotHash),
    ).rejects.toMatchObject({ code: 'INVENTORY_CHANGED_SINCE_DRY_RUN' });
  });
  it('PATCH validates quantity, available stock, hidden variant/product/combo and rolls back failures', async () => {
    const v = variants[24]!;
    await prisma.productVariant.update({ where: { id: v.id }, data: { stockQuantity: 3 } });
    const c = await prisma.cartItem.create({
      data: { userId: member.id, variantId: v.id, quantity: 1 },
    });
    for (const n of [0, -1, 1.5, 4]) await expect(patchCart(member, c.id, n)).rejects.toBeDefined();
    expect((await prisma.cartItem.findUniqueOrThrow({ where: { id: c.id } })).quantity).toBe(1);
    await prisma.productVariant.update({ where: { id: v.id }, data: { isActive: false } });
    await expect(patchCart(member, c.id, 2)).rejects.toMatchObject({ code: 'INSUFFICIENT_STOCK' });
    await prisma.productVariant.update({ where: { id: v.id }, data: { isActive: true } });
    await prisma.product.update({ where: { id: productId }, data: { isPublished: false } });
    await expect(patchCart(member, c.id, 2)).rejects.toBeDefined();
    await prisma.product.update({ where: { id: productId }, data: { isPublished: true } });
    await expect(patchCart(member, c.id, 2)).resolves.toBeDefined();
    await prisma.cartItem.delete({ where: { id: c.id } });
    const combo = await prisma.combo.create({
      data: {
        slug: `step4-${suffix}`,
        titleVi: 'Combo',
        comboPrice: 100000,
        isPublished: false,
        items: { create: { variantId: v.id, quantity: 1 } },
      },
    });
    const item = await prisma.cartItem.create({
      data: { userId: member.id, comboId: combo.id, quantity: 1 },
    });
    await expect(patchCart(member, item.id, 2)).rejects.toMatchObject({
      code: 'PRODUCT_NOT_FOUND',
    });
  });
});

describe('Step4 ZIP preflight', () => {
  it('accepts normal XLSX and CSV', async () => {
    const buffer = await buildSpreadsheet(
      ['sku', 'stockQuantity'],
      [{ sku: 'A', stockQuantity: 2 }],
      'xlsx',
    );
    expect(() => validateXlsxArchive(buffer)).not.toThrow();
    expect(await parseSpreadsheet(buffer, 'xlsx')).toHaveLength(1);
    expect(await parseSpreadsheet(Buffer.from('sku,stockQuantity\nA,2\n'), 'csv')).toHaveLength(1);
  });
  it.each(['count', 'size', 'ratio', 'lying', 'truncated'] as const)(
    'rejects %s archive before load',
    async (kind) => {
      let b = await buildSpreadsheet(
        ['sku', 'stockQuantity'],
        [{ sku: 'A', stockQuantity: 2 }],
        'xlsx',
      );
      const end = b.lastIndexOf(Buffer.from([0x50, 0x4b, 0x05, 0x06]));
      const start = b.readUInt32LE(end + 16);
      if (kind === 'count') b.writeUInt16LE(101, end + 10);
      if (kind === 'size') b.writeUInt32LE(51 * 1024 * 1024, start + 24);
      if (kind === 'ratio') {
        b.writeUInt32LE(1000, start + 24);
        b.writeUInt32LE(1, start + 20);
      }
      if (kind === 'lying') {
        const compressed = deflateRawSync(Buffer.alloc(1024 * 1024));
        const local = Buffer.alloc(30);
        local.writeUInt32LE(0x04034b50);
        local.writeUInt16LE(8, 8);
        local.writeUInt16LE(1, 26);
        const central = Buffer.alloc(46);
        central.writeUInt32LE(0x02014b50);
        central.writeUInt16LE(8, 10);
        central.writeUInt32LE(compressed.length, 20);
        central.writeUInt32LE(1, 24);
        central.writeUInt16LE(1, 28);
        const e = Buffer.alloc(22);
        e.writeUInt32LE(0x06054b50);
        e.writeUInt16LE(1, 8);
        e.writeUInt16LE(1, 10);
        e.writeUInt32LE(47, 12);
        e.writeUInt32LE(31 + compressed.length, 16);
        b = Buffer.concat([local, Buffer.from('A'), compressed, central, Buffer.from('A'), e]);
      }
      if (kind === 'truncated') b = b.subarray(0, b.length - 5);
      await expect(parseSpreadsheet(b, 'xlsx')).rejects.toMatchObject({
        code: 'EXCEL_INVALID_FILE',
      });
    },
  );
});
