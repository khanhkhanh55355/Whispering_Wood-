import { cleanupAuditLogs } from './helpers/audit-cleanup';
import { randomBytes, randomUUID } from 'node:crypto';
import type { CategoryCode, User } from '@prisma/client';
import request from 'supertest';
import jwt from 'jsonwebtoken';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createApp } from '../src/app';
import { env } from '../src/config/env';
import { prisma } from '../src/lib/prisma';
import { signAccessToken } from '../src/lib/crypto';
import { canonicalEmail } from '../src/lib/canonical';
import { logger } from '../src/lib/logger';
import { globalRateLimit, lookupRateLimit } from '../src/middlewares/rateLimit.middleware';

// HTTP integration sentinels complement the transaction/concurrency suites documented
// in STEP_4A2_VERIFICATION.md. Every fixture is isolated to whispering_test by setup.ts.
const users: string[] = [],
  products: string[] = [],
  combos: string[] = [],
  studios: string[] = [];
const saved = {
  mode: env.NODE_ENV,
  origin: env.ORIGIN_VERIFY_SECRET,
  ip: env.CLIENT_IP_SOURCE,
  turnstile: env.TURNSTILE_SECRET_KEY,
  cloud: env.CLOUDINARY_CLOUD_NAME,
};
let serial = 0;
const app = createApp();
const auth = (user: User) => ({ Authorization: `Bearer ${signAccessToken(user)}` });
const ip = () => `198.51.${++serial % 250}.${1 + (randomBytes(1)[0]! % 250)}`;
const phone = () =>
  `09${String(Number.parseInt(randomBytes(4).toString('hex'), 16) % 100000000).padStart(8, '0')}`;
beforeEach(() => {
  env.CLIENT_IP_SOURCE = 'railway';
  env.TURNSTILE_SECRET_KEY = undefined;
  env.CLOUDINARY_CLOUD_NAME = 'demo';
  globalRateLimit.resetKey('::ffff:127.0.0.1');
  lookupRateLimit.resetKey('::ffff:127.0.0.1');
  vi.spyOn(logger, 'error').mockImplementation(() => {});
});
afterEach(async () => {
  Object.assign(env, {
    NODE_ENV: saved.mode,
    ORIGIN_VERIFY_SECRET: saved.origin,
    CLIENT_IP_SOURCE: saved.ip,
    TURNSTILE_SECRET_KEY: saved.turnstile,
    CLOUDINARY_CLOUD_NAME: saved.cloud,
  });
  vi.restoreAllMocks();
  const orders = await prisma.order.findMany({
    where: { items: { some: { variant: { productId: { in: products } } } } },
    select: { id: true },
  });
  const orderIds = orders.map((o) => o.id);
  await prisma.pointTransaction.deleteMany({
    where: { OR: [{ userId: { in: users } }, { orderId: { in: orderIds } }] },
  });
  await prisma.order.deleteMany({ where: { id: { in: orderIds } } });
  await cleanupAuditLogs({ actorId: { in: users } });
  await prisma.combo.deleteMany({ where: { id: { in: combos } } });
  await prisma.product.deleteMany({ where: { id: { in: products } } });
  await prisma.studio.deleteMany({ where: { id: { in: studios } } });
  await prisma.supportConversation.deleteMany({ where: { userId: { in: users } } });
  await prisma.user.deleteMany({ where: { id: { in: users } } });
  for (const rows of [users, products, combos, studios]) rows.length = 0;
});
async function member(role: 'MEMBER' | 'ADMIN' | 'STAFF' = 'MEMBER') {
  const user = await prisma.user.create({
    data: {
      role,
      fullName: 'Regression',
      email: `${randomUUID()}@example.test`,
      phone: phone(),
      emailVerifiedAt: new Date(),
    },
  });
  users.push(user.id);
  return user;
}
async function product(code: CategoryCode = 'TAROT', limited = false) {
  const category = await prisma.category.upsert({
    where: { code },
    create: { code, slug: code.toLowerCase() },
    update: {},
  });
  const row = await prisma.product.create({
    data: {
      categoryId: category.id,
      slug: randomUUID(),
      titleVi: 'Regression',
      titleEn: 'Regression',
      isPublished: true,
      variants: {
        create: {
          sku: randomUUID(),
          slug: 'standard',
          nameVi: 'Standard',
          price: 100000,
          stockQuantity: 100,
          isLimited: limited,
        },
      },
    },
    include: { variants: true },
  });
  products.push(row.id);
  return row;
}
function checkout(variantId: string, user?: User) {
  return {
    items: [{ variantId, quantity: 1 }],
    customerName: 'Regression',
    customerPhone: user?.phone ?? phone(),
    customerEmail: user?.email ?? `${randomUUID()}@example.test`,
    province: 'HCM',
    district: '1',
    ward: '1',
    street: 'Forest',
    acceptedPolicy: true,
  };
}

describe('Security regression v4 — real HTTP boundaries', () => {
  it('EC-01: rejects 6 ordinary, 3 Limited and 21 expanded units without reserving stock', async () => {
    const user = await member();
    const ordinary = await Promise.all(Array.from({ length: 5 }, () => product()));
    const limited = await product('TAROT', true);
    const baskets = [
      [{ variantId: ordinary[0]!.variants[0]!.id, quantity: 6 }],
      [{ variantId: limited.variants[0]!.id, quantity: 3 }],
      ordinary.map((p, i) => ({ variantId: p.variants[0]!.id, quantity: i === 4 ? 1 : 5 })),
    ];
    for (const items of baskets) {
      const res = await request(app)
        .post('/api/v1/orders')
        .set(auth(user))
        .set('x-real-ip', ip())
        .send({ ...checkout(items[0]!.variantId, user), items });
      expect(res.status).toBe(400);
      expect(res.body.error.code).toBe('ORDER_QUANTITY_LIMIT');
    }
    expect(await prisma.order.count({ where: { userId: user.id } })).toBe(0);
    expect(
      (await prisma.productVariant.findMany({ where: { productId: { in: products } } })).every(
        (v) => v.stockQuantity === 100,
      ),
    ).toBe(true);
  });

  it('EC-01: third pending exposes only owner summaries, never a different Member or a contact claimant on the same IP', async () => {
    const owner = await member(),
      stranger = await member(),
      p = await product(),
      shared = ip();
    const codes: string[] = [];
    for (let n = 0; n < 2; n++) {
      const res = await request(app)
        .post('/api/v1/orders')
        .set(auth(owner))
        .set('x-real-ip', shared)
        .send(checkout(p.variants[0]!.id, owner));
      expect(res.status).toBe(201);
      codes.push(res.body.data.orderCode);
    }
    const own = await request(app)
      .post('/api/v1/orders')
      .set(auth(owner))
      .set('x-real-ip', shared)
      .send(checkout(p.variants[0]!.id, owner));
    expect(own.status).toBe(429);
    expect(own.body.error.code).toBe('PENDING_ORDER_LIMIT');
    expect(
      own.body.error.pendingOrders.map((o: { orderCode: string }) => o.orderCode).sort(),
    ).toEqual(codes.sort());
    for (const row of own.body.error.pendingOrders)
      expect(Object.keys(row).sort()).toEqual([
        'expiresAt',
        'finalAmount',
        'itemCount',
        'orderCode',
      ]);
    const other = await request(app)
      .post('/api/v1/orders')
      .set(auth(stranger))
      .set('x-real-ip', shared)
      .send(checkout(p.variants[0]!.id, stranger));
    expect(other.status).toBe(429);
    expect(other.body.error.pendingOrders).toEqual([]);
    const claimant = await request(app)
      .post('/api/v1/orders')
      .set('x-real-ip', shared)
      .send(checkout(p.variants[0]!.id, owner));
    expect(claimant.status).toBe(429);
    expect(claimant.body.error.pendingOrders).toEqual([]);
  });

  it('EC-01/15: a Guest token reveals only its own pending order and contact never authorizes a GET', async () => {
    const p = await product(),
      shared = ip(),
      body = checkout(p.variants[0]!.id);
    const a = await request(app).post('/api/v1/orders').set('x-real-ip', shared).send(body);
    const b = await request(app).post('/api/v1/orders').set('x-real-ip', shared).send(body);
    expect(a.status).toBe(201);
    expect(b.status).toBe(201);
    const scoped = await request(app)
      .post('/api/v1/orders')
      .set('x-real-ip', shared)
      .set('x-guest-order-token', a.body.data.guestOrderToken)
      .send(body);
    expect(scoped.status).toBe(429);
    expect(scoped.body.error.pendingOrders).toHaveLength(1);
    expect(scoped.body.error.pendingOrders[0].orderCode).toBe(a.body.data.orderCode);
    const unsafe = await request(app)
      .get(`/api/v1/orders/${a.body.data.orderCode}`)
      .query({ contact: body.customerEmail })
      .set('x-real-ip', shared);
    expect(unsafe.status).toBe(404);
    const valid = await request(app)
      .get(`/api/v1/orders/${a.body.data.orderCode}`)
      .set('x-guest-order-token', a.body.data.guestOrderToken)
      .set('x-real-ip', shared);
    expect(valid.status).toBe(200);
    expect(valid.headers['cache-control']).toBe('no-store, private');
    expect(JSON.stringify(valid.body)).not.toContain('canonicalEmail');
  });

  it('EC-02: exact accessory/deck/Combo shipping matrix goes through the preview route', async () => {
    const deck = await product(),
      accessory = await product('ACCESSORY');
    const combo = await prisma.combo.create({
      data: {
        slug: randomUUID(),
        titleVi: 'Two decks',
        comboPrice: 180000,
        isPublished: true,
        items: { create: { variantId: deck.variants[0]!.id, quantity: 2 } },
      },
    });
    combos.push(combo.id);
    const cases = [
      { items: [{ variantId: accessory.variants[0]!.id, quantity: 2 }], free: false },
      {
        items: [
          { variantId: deck.variants[0]!.id, quantity: 1 },
          { variantId: accessory.variants[0]!.id, quantity: 1 },
        ],
        free: false,
      },
      {
        items: [
          { variantId: deck.variants[0]!.id, quantity: 2 },
          { variantId: accessory.variants[0]!.id, quantity: 1 },
        ],
        free: true,
      },
      { items: [{ comboId: combo.id, quantity: 1 }], free: true },
    ];
    for (const row of cases) {
      const res = await request(app)
        .post('/api/v1/orders/preview')
        .set('x-real-ip', ip())
        .send({ items: row.items, shippingMethod: 'SPX_STANDARD' });
      expect(res.status).toBe(200);
      expect(res.body.data.isFreeShipApplied).toBe(row.free);
    }
  });

  it('EC-04/09: profile birthday remains locked and internal JWTs carry exactly twelve hours', async () => {
    const user = await member();
    expect(
      (await request(app).patch('/api/v1/me').set(auth(user)).send({ birthday: '1990-01-01' }))
        .status,
    ).toBe(200);
    const changed = await request(app)
      .patch('/api/v1/me')
      .set(auth(user))
      .send({ birthday: '1991-01-01' });
    expect(changed.status).toBe(400);
    expect(changed.body.error.code).toBe('BIRTHDAY_LOCKED');
    for (const role of ['ADMIN', 'STAFF'] as const) {
      const token = jwt.decode(signAccessToken(await member(role))) as jwt.JwtPayload;
      expect(token.exp! - token.iat!).toBe(43200);
    }
    expect(canonicalEmail('a.b.c+1@gmail.com')).toBe(canonicalEmail('abc@gmail.com'));
  });

  it('TA-09: successful private routes mounted after Catalog retain no-store while Catalog stays publicly cacheable', async () => {
    const user = await member(),
      staff = await member('STAFF');
    expect(
      (await request(app).post('/api/v1/support/live-chat/session').set(auth(user)).send({}))
        .status,
    ).toBe(201);
    for (const [path, actor] of [
      ['/cart', user],
      ['/support/live-chat/messages', user],
      ['/staff/dashboard', staff],
    ] as const) {
      const res = await request(app).get(`/api/v1${path}`).set(auth(actor));
      expect(res.status).toBe(200);
      expect(res.headers['cache-control']).toBe('no-store, private');
    }
    const publicRead = await request(app).get('/api/v1/store/config');
    expect(publicRead.status).toBe(200);
    expect(publicRead.headers['cache-control']).toContain('public');
  });

  it('EC-12/14: sign route refuses oversized metadata and foreign-cloud evidence before storing it', async () => {
    const user = await member();
    for (const [mimeType, limit] of [
      ['image/png', 10],
      ['video/mp4', 50],
    ] as const) {
      const res = await request(app)
        .post('/api/v1/support/media/sign')
        .set(auth(user))
        .send({ mimeType, sizeBytes: limit * 1024 * 1024 + 1 });
      expect(res.status).toBe(400);
      expect(res.body.error.code).toBe('VALIDATION_ERROR');
    }
    expect(
      (await request(app).post('/api/v1/support/live-chat/session').set(auth(user)).send({}))
        .status,
    ).toBe(201);
    const invalid = await request(app)
      .post('/api/v1/support/live-chat/messages')
      .set(auth(user))
      .send({
        body: 'Evidence',
        attachments: ['https://res.cloudinary.com/foreign-cloud/image/upload/a.png'],
      });
    expect(invalid.status).toBe(400);
    expect(invalid.body.error.code).toBe('VALIDATION_ERROR');
    expect(await prisma.supportMessage.count({ where: { senderId: user.id } })).toBe(0);
  });

  it('EC-14/TA-05/06: caps tags/vouchers and rejects excessive depth and null bytes in the real middleware chain', async () => {
    const admin = await member('ADMIN'),
      p = await product();
    const tags = await request(app)
      .put(`/api/v1/admin/products/${p.id}/tags`)
      .set(auth(admin))
      .send({ tagIds: Array.from({ length: 11 }, () => randomUUID()) });
    expect(tags.status).toBe(400);
    const voucher = await request(app)
      .post('/api/v1/orders/preview')
      .send({
        items: [{ variantId: p.variants[0]!.id, quantity: 1 }],
        voucherCodes: ['A', 'B', 'C'],
      });
    expect(voucher.status).toBe(400);
    let deep: unknown = {};
    for (let n = 0; n < 11; n++) deep = { nested: deep };
    const depth = await request(app).post('/api/v1/orders/preview').send(deep);
    expect(depth.status).toBe(400);
    expect(depth.body.error.code).toBe('JSON_DEPTH_EXCEEDED');
    const nul = await request(app).post('/api/v1/orders/preview').send({ note: 'bad\u0000value' });
    expect(nul.status).toBe(400);
    expect(nul.body.error.code).toBe('INPUT_NULL_BYTE');
  });

  it('TA-07/09: production origin secret and Fetch Metadata fail closed, including PII error responses', async () => {
    env.NODE_ENV = 'production';
    env.ORIGIN_VERIFY_SECRET = 'regression-origin-fixture-only';
    for (const prefix of ['me', 'orders', 'cart', 'auth', 'support', 'staff', 'admin']) {
      const res = await request(app).get(`/api/v1/${prefix}/regression`);
      expect(res.status).toBe(403);
      expect(res.body.error.code).toBe('ORIGIN_VERIFY_REJECTED');
      expect(res.headers['cache-control']).toBe('no-store, private');
    }
    const allowed = await request(app)
      .get('/api/v1/products?limit=1')
      .set('x-origin-verify', env.ORIGIN_VERIFY_SECRET);
    expect(allowed.status).toBe(200);
    const cross = await request(app)
      .post('/api/v1/orders')
      .set('x-origin-verify', env.ORIGIN_VERIFY_SECRET)
      .set('sec-fetch-site', 'cross-site')
      .send({});
    expect(cross.status).toBe(403);
    expect(cross.body.error.code).toBe('CSRF_ORIGIN_REJECTED');
  });

  it('NF-01/02: ADMIN cannot delete Studio or highlight empty stock; exact Studio filter excludes other products', async () => {
    const admin = await member('ADMIN'),
      p = await product(),
      other = await product();
    const created = await request(app)
      .post('/api/v1/admin/studios')
      .set(auth(admin))
      .send({ name: randomUUID(), slug: `regression-${randomUUID()}` });
    expect(created.status).toBe(201);
    studios.push(created.body.data.id);
    await prisma.product.update({ where: { id: p.id }, data: { studioId: created.body.data.id } });
    const deleted = await request(app)
      .delete(`/api/v1/admin/studios/${created.body.data.id}`)
      .set(auth(admin));
    expect(deleted.status).toBe(409);
    expect(deleted.body.error.code).toBe('STUDIO_DELETE_FORBIDDEN');
    const filtered = await request(app)
      .get('/api/v1/products')
      .query({ studio: created.body.data.slug });
    expect(filtered.status).toBe(200);
    expect(filtered.body.data.map((row: { id: string }) => row.id)).toEqual([p.id]);
    expect(JSON.stringify(filtered.body)).not.toContain(other.id);
    await prisma.productVariant.update({
      where: { id: p.variants[0]!.id },
      data: { stockQuantity: 0 },
    });
    const highlight = await request(app)
      .patch(`/api/v1/admin/products/${p.id}`)
      .set(auth(admin))
      .send({ isCollectorHighlight: true, collectorBadge: 'LIMITED' });
    expect(highlight.status).toBe(400);
    expect(highlight.body.error.code).toBe('COLLECTOR_REQUIRES_IN_STOCK');
  });

  it('Drift-Audit: strips internal Order fields on GET /me/orders, returns qrUrl on lookup, syncs canonicalEmail on Admin account CRUD, and enforces preview quantity & admin media caps', async () => {
    const admin = await member('ADMIN');
    const createdEmail = `A.B+drift-${randomUUID().slice(0, 6)}@gmail.com`;
    const createdAcc = await request(app).post('/api/v1/admin/customers').set(auth(admin)).send({
      email: createdEmail,
      password: 'Password123',
      fullName: 'Drift Customer',
    });
    expect(createdAcc.status).toBe(201);
    const createdUserId = createdAcc.body.data.id as string;
    users.push(createdUserId);
    const dbUser1 = await prisma.user.findUniqueOrThrow({ where: { id: createdUserId } });
    expect(dbUser1.canonicalEmail).toBe(canonicalEmail(createdEmail));

    const nextEmail = `C.D+drift-${randomUUID().slice(0, 6)}@googlemail.com`;
    const patchedAcc = await request(app)
      .patch(`/api/v1/admin/customers/${createdUserId}`)
      .set(auth(admin))
      .send({ email: nextEmail, reason: 'Cập nhật email khách' });
    expect(patchedAcc.status).toBe(200);
    const dbUser2 = await prisma.user.findUniqueOrThrow({ where: { id: createdUserId } });
    expect(dbUser2.canonicalEmail).toBe(canonicalEmail(nextEmail));

    const p = await product();
    const previewOver = await request(app)
      .post('/api/v1/orders/preview')
      .send({ items: [{ variantId: p.variants[0]!.id, quantity: 6 }] });
    expect(previewOver.status).toBe(400);
    expect(previewOver.body.error.code).toBe('ORDER_QUANTITY_LIMIT');

    const adminMediaOver = await request(app)
      .post('/api/v1/admin/media/sign')
      .set(auth(admin))
      .send({
        mimeType: 'image/png',
        sizeBytes: 10 * 1024 * 1024 + 1,
        scope: 'product',
        productId: p.id,
      });
    expect(adminMediaOver.status).toBe(400);

    const createdOrder = await request(app)
      .post('/api/v1/orders')
      .set(auth(dbUser2))
      .set('X-Real-IP', ip())
      .send({
        items: [{ variantId: p.variants[0]!.id, quantity: 1 }],
        customerName: 'Drift Member',
        customerPhone: phone(),
        customerEmail: dbUser2.email,
        province: 'TP.HCM',
        district: 'Q1',
        ward: 'P1',
        street: '10 Nguyen Hue',
        shippingMethod: 'SPX_STANDARD',
        acceptedPolicy: true,
      });
    expect(createdOrder.status).toBe(201);
    const orderCode = createdOrder.body.data.orderCode as string;

    const myOrders = await request(app).get('/api/v1/me/orders').set(auth(dbUser2));
    expect(myOrders.status).toBe(200);
    const found = myOrders.body.data.find((o: { orderCode: string }) => o.orderCode === orderCode);
    expect(found).toBeDefined();
    for (const forbidden of [
      'checkoutKey',
      'checkoutHash',
      'clientIpHash',
      'canonicalEmail',
      'checkoutWarnings',
    ])
      expect(found).not.toHaveProperty(forbidden);

    const looked = await request(app)
      .post('/api/v1/orders/lookup')
      .set('X-Real-IP', ip())
      .send({ orderCode, contact: dbUser2.email });
    expect(looked.status).toBe(200);
    expect(looked.body.data.qrUrl).toMatch(/^https:\/\/qr\.sepay\.vn\/img\?/);

    await prisma.order.delete({ where: { orderCode } });
    const removedAcc = await request(app)
      .delete(`/api/v1/admin/customers/${createdUserId}`)
      .set(auth(admin))
      .send({ reason: 'Xóa tài khoản test' });
    expect(removedAcc.status).toBe(200);
    const dbUser3 = await prisma.user.findUniqueOrThrow({ where: { id: createdUserId } });
    expect(dbUser3.canonicalEmail).toBeNull();
    expect(dbUser3.emailVerifiedAt).toBeNull();
  });
});
