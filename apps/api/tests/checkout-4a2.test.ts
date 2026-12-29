import { cleanupAuditLogs } from './helpers/audit-cleanup';
import { randomUUID, randomBytes } from 'node:crypto';
import request from 'supertest';
import jwt from 'jsonwebtoken';
import { Prisma, type User } from '@prisma/client';
import { beforeEach, afterEach, expect, it, vi } from 'vitest';
import { prisma } from '../src/lib/prisma';
import { env } from '../src/config/env';
import { createApp } from '../src/app';
import { checkoutSchema, manualMatchSchema } from '../src/validators/orders.schema';
import { createOrder, getOrder, lookupOrder, selfCancel } from '../src/services/orders.service';
import { checkoutIdentities, lockCheckoutIdentities } from '../src/services/checkout-security';
import { quoteOrder } from '../src/services/pricing.service';
import { signAccessToken } from '../src/lib/crypto';
import { canonicalEmail } from '../src/lib/canonical';
import {
  handleSepay,
  matchUnmatched,
  refundOrder,
  cancelByAdmin,
} from '../src/services/sepay.service';
import { shippingInfo } from '../src/services/staff.service';
import { releaseExpiredOrders } from '../src/jobs/release-expired-orders.job';
import * as mail from '../src/integrations/resend.adapter';
import { logger } from '../src/lib/logger';
import {
  lookupRateLimit,
  cancelRateLimit,
  voucherMissIpRateLimit,
  voucherMissUserRateLimit,
} from '../src/middlewares/rateLimit.middleware';

const userIds: string[] = [],
  productIds: string[] = [],
  orderIds: string[] = [],
  voucherIds: string[] = [],
  unmatchedIds: string[] = [];
const originalEnv = { key: env.TURNSTILE_SECRET_KEY, ip: env.CLIENT_IP_SOURCE };
let setting: Awaited<ReturnType<typeof prisma.storeSetting.findUniqueOrThrow>>;
const phone = () => `09${String(Math.floor(Math.random() * 100000000)).padStart(8, '0')}`;
const code = () => `WW${Date.now()}${randomBytes(4).toString('hex').toUpperCase()}`;
beforeEach(async () => {
  vi.spyOn(mail, 'sendEmail').mockResolvedValue(undefined);
  vi.spyOn(logger, 'error').mockImplementation(() => {});
  setting = await prisma.storeSetting.upsert({ where: { id: 'default' }, create: {}, update: {} });
  await prisma.storeSetting.update({
    where: { id: 'default' },
    data: {
      maxOrderDiscountPercent: 10,
      birthdayUserOffer: Prisma.DbNull,
      birthdayShopOffer: Prisma.DbNull,
    },
  });
});
afterEach(async () => {
  vi.useRealTimers();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  env.TURNSTILE_SECRET_KEY = originalEnv.key;
  env.CLIENT_IP_SOURCE = originalEnv.ip;
  await prisma.refundRecord.deleteMany({ where: { orderId: { in: orderIds } } });
  await prisma.paymentTransaction.deleteMany({ where: { orderId: { in: orderIds } } });
  await prisma.pointTransaction.deleteMany({
    where: { OR: [{ orderId: { in: orderIds } }, { userId: { in: userIds } }] },
  });
  await prisma.order.deleteMany({ where: { id: { in: orderIds } } });
  await prisma.unmatchedPayment.deleteMany({ where: { id: { in: unmatchedIds } } });
  await cleanupAuditLogs({ OR: [{ actorId: { in: userIds } }, { entityId: { in: orderIds } }] });
  await prisma.product.deleteMany({ where: { id: { in: productIds } } });
  await prisma.voucher.deleteMany({ where: { id: { in: voucherIds } } });
  await prisma.user.deleteMany({ where: { id: { in: userIds } } });
  await prisma.storeSetting.update({
    where: { id: 'default' },
    data: {
      maxOrderDiscountPercent: setting.maxOrderDiscountPercent,
      birthdayUserOffer: setting.birthdayUserOffer ?? Prisma.DbNull,
      birthdayShopOffer: setting.birthdayShopOffer ?? Prisma.DbNull,
    },
  });
  for (const ids of [userIds, productIds, orderIds, voucherIds, unmatchedIds]) ids.length = 0;
});
async function member(data: Partial<Prisma.UserCreateInput> = {}) {
  const row = await prisma.user.create({
    data: {
      email: `${randomUUID()}@example.com`,
      fullName: '4A2',
      phone: phone(),
      emailVerifiedAt: new Date(),
      ...data,
    },
  });
  userIds.push(row.id);
  return row;
}
async function variant(
  categoryCode: 'TAROT' | 'ORACLE' | 'LENORMAND' | 'ACCESSORY' | 'OTHER' = 'TAROT',
  limited = false,
  highlight = false,
) {
  const category = await prisma.category.upsert({
    where: { code: categoryCode },
    create: {
      code: categoryCode,
      slug:
        categoryCode === 'ACCESSORY'
          ? 'phu-kien'
          : categoryCode === 'OTHER'
            ? 'khac'
            : categoryCode.toLowerCase(),
    },
    update: {},
  });
  const row = await prisma.product.create({
    data: {
      categoryId: category.id,
      slug: randomUUID(),
      titleVi: 'Deck',
      titleEn: 'Deck',
      isPublished: true,
      isCollectorHighlight: highlight,
      variants: {
        create: {
          sku: randomUUID(),
          slug: 'standard',
          nameVi: 'Standard',
          stockQuantity: 200,
          price: 100000,
          isLimited: limited,
        },
      },
    },
    include: { variants: true },
  });
  productIds.push(row.id);
  return row.variants[0]!;
}
function input(variantId: string, user?: User, quantity = 1) {
  return checkoutSchema.parse({
    items: [{ variantId, quantity }],
    customerName: 'Customer',
    customerPhone: user?.phone ?? phone(),
    customerEmail: user?.email ?? `${randomUUID()}@example.com`,
    province: 'HCM',
    district: '1',
    ward: '1',
    street: 'Forest',
    acceptedPolicy: true,
  });
}
async function checkout(
  body: ReturnType<typeof input>,
  user?: User,
  context: Parameters<typeof createOrder>[2] = {},
) {
  const row = await createOrder(body, user, context);
  orderIds.push(row.id);
  return row;
}
async function rawOrder(data: Partial<Prisma.OrderUncheckedCreateInput> = {}) {
  const row = await prisma.order.create({
    data: {
      orderCode: code(),
      customerName: 'Customer',
      customerPhone: phone(),
      customerEmail: `${randomUUID()}@example.com`,
      province: 'HCM',
      district: '1',
      ward: '1',
      street: 'Forest',
      shippingMethod: 'SPX_STANDARD',
      subtotal: 100000,
      finalAmount: 100000,
      expiresAt: new Date(Date.now() + 600000),
      ...data,
    },
  });
  orderIds.push(row.id);
  return row;
}
async function voucher() {
  const row = await prisma.voucher.create({
    data: {
      code: randomUUID(),
      discountType: 'FIXED',
      discountValue: 10000,
      perUserLimit: 5,
      startAt: new Date(Date.now() - 86400000),
      endAt: new Date(Date.now() + 86400000),
    },
  });
  voucherIds.push(row.id);
  return row;
}
async function quote(
  body: ReturnType<typeof input>,
  user: User | null = null,
  overrides: Partial<typeof setting> = {},
) {
  return prisma.$transaction((tx) =>
    quoteOrder(
      tx,
      body,
      user,
      {
        ...setting,
        maxOrderDiscountPercent: 10,
        birthdayUserOffer: null,
        birthdayShopOffer: null,
        ...overrides,
      },
      false,
      { customerEmail: body.customerEmail, customerPhone: body.customerPhone },
    ),
  );
}
function payload(orderCode: string, amount = 100000) {
  return {
    id: Number(`${Date.now()}${Math.floor(Math.random() * 100)}`),
    accountNumber: env.SEPAY_ACCOUNT_NUMBER,
    gateway: env.SEPAY_BANK_CODE,
    transferType: 'in' as const,
    transferAmount: amount,
    content: orderCode,
    transactionDate: new Date(Date.now() + 7 * 3600_000)
      .toISOString()
      .slice(0, 19)
      .replace('T', ' '),
  };
}
async function unmatched(orderCode: string, amount: number, destination = true) {
  const data = payload(orderCode, amount);
  if (!destination) data.accountNumber = 'wrong';
  const row = await prisma.unmatchedPayment.create({
    data: {
      sepayTxId: String(data.id),
      amount,
      content: orderCode,
      receivedAt: new Date(),
      rawPayload: data,
    },
  });
  unmatchedIds.push(row.id);
  return row;
}
async function payment(orderId: string, amount: number) {
  await prisma.paymentTransaction.create({
    data: {
      orderId,
      amount,
      sepayTxId: randomUUID(),
      content: 'Fixture',
      rawPayload: {},
      paidAt: new Date(),
    },
  });
}

it('counts only decks including combo components for checkout and Staff shipping edits', async () => {
  const deck = await variant(),
    accessory = await variant('ACCESSORY'),
    other = await variant('OTHER');
  expect((await quote(input(accessory.id, undefined, 2))).isFreeShipApplied).toBe(false);
  expect(
    (
      await quote({
        ...input(deck.id),
        items: [
          { variantId: deck.id, quantity: 1 },
          { variantId: other.id, quantity: 4 },
        ],
      })
    ).isFreeShipApplied,
  ).toBe(false);
  const combo = await prisma.combo.create({
    data: {
      slug: randomUUID(),
      titleVi: 'Bundle',
      titleEn: 'Bundle',
      comboPrice: 180000,
      isPublished: true,
      items: {
        create: [
          { variantId: deck.id, quantity: 2 },
          { variantId: accessory.id, quantity: 1 },
        ],
      },
    },
  });
  try {
    expect(
      (await quote({ ...input(deck.id), items: [{ comboId: combo.id, quantity: 1 }] }))
        .isFreeShipApplied,
    ).toBe(true);
    const staff = await member({ role: 'STAFF' });
    const order = await rawOrder({
      status: 'PAID',
      items: {
        create: [
          {
            variantId: accessory.id,
            productTitle: 'Accessory',
            variantName: 'Standard',
            quantity: 2,
            unitPrice: 100000,
            stockModeAtBuy: 'IN_STOCK',
          },
        ],
      },
    });
    expect(
      (
        await shippingInfo(
          order.id,
          { shippingMethod: 'SPX_STANDARD', reason: 'Verify deck rule' },
          staff,
        )
      ).isFreeShipApplied,
    ).toBe(false);
    const oracle = await variant('ORACLE'),
      lenormand = await variant('LENORMAND');
    expect(
      (
        await quote({
          ...input(oracle.id),
          items: [
            { variantId: oracle.id, quantity: 1 },
            { variantId: lenormand.id, quantity: 1 },
          ],
        })
      ).isFreeShipApplied,
    ).toBe(true);
  } finally {
    await prisma.combo.delete({ where: { id: combo.id } });
  }
});

it('caps each benefit at 5% of full-price goods when sale goods are mixed in', async () => {
  const full = await variant(),
    sale = await variant();
  await prisma.productVariant.update({ where: { id: sale.id }, data: { salePrice: 50000 } });
  const user = await member({ availablePoints: 100000 });
  const v = await voucher();
  const result = await quote(
    {
      ...input(full.id, user),
      items: [
        { variantId: full.id, quantity: 1 },
        { variantId: sale.id, quantity: 1 },
      ],
      voucherCode: v.code,
      redeemPoints: 100000,
    },
    user,
  );
  expect(result.subtotal).toBe(150000);
  expect(result.pointsUsed).toBe(5000);
  expect(result.discountAmount).toBe(10000);
});

it.each([
  [false, false, 6],
  [true, false, 4],
  [false, true, 4],
] as const)(
  'allows multi-unit purchases without artificial per-SKU caps (limited=%s highlight=%s)',
  async (limited, highlight, qty) => {
    const sku = await variant('TAROT', limited, highlight);
    const user = await member();
    const accepted = await checkout(input(sku.id, user, qty), user);
    expect(accepted).not.toHaveProperty('canonicalEmail');
    expect(
      (await prisma.order.findUniqueOrThrow({ where: { id: accepted.id } })).canonicalEmail,
    ).toBe(canonicalEmail(user.email));
    expect(
      (await prisma.productVariant.findUniqueOrThrow({ where: { id: sku.id } })).stockQuantity,
    ).toBe(200 - qty);
  },
);

it('allows orders above twenty units within stock and still rejects combined direct + combo demand exceeding stock', async () => {
  const skus = await Promise.all(Array.from({ length: 5 }, () => variant()));
  const user = await member();
  const largeOrder = await checkout(
    { ...input(skus[0]!.id, user), items: skus.map((v) => ({ variantId: v.id, quantity: 5 })) },
    user,
  );
  expect(largeOrder.items.reduce((sum, item) => sum + item.quantity, 0)).toBe(25);
  await prisma.productVariant.update({ where: { id: skus[0]!.id }, data: { stockQuantity: 5 } });
  const combo = await prisma.combo.create({
    data: {
      slug: randomUUID(),
      titleVi: 'Bundle',
      titleEn: 'Bundle',
      comboPrice: 100000,
      isPublished: true,
      items: { create: { variantId: skus[0]!.id, quantity: 3 } },
    },
  });
  try {
    await expect(
      checkout(
        {
          ...input(skus[0]!.id, user),
          items: [
            { comboId: combo.id, quantity: 1 },
            { variantId: skus[0]!.id, quantity: 3 },
          ],
        },
        user,
      ),
    ).rejects.toMatchObject({ code: 'INSUFFICIENT_STOCK' });
  } finally {
    await prisma.combo.delete({ where: { id: combo.id } });
  }
});

it('serializes canonical identities across aliases/IPs and discloses no other person on a shared IP', async () => {
  const sku = await variant();
  const ip = randomUUID();
  const a = input(sku.id);
  a.customerEmail = `a.b${randomUUID()}+first@gmail.com`;
  await checkout(a, undefined, { ip });
  const second = await checkout(
    { ...a, customerPhone: phone(), customerEmail: a.customerEmail.replace('+first', '+second') },
    undefined,
    { ip: randomUUID() },
  );
  const errors = await Promise.allSettled([
    checkout({ ...a, customerPhone: phone() }, undefined, { ip: randomUUID() }),
    checkout({ ...a, customerPhone: phone() }, undefined, { ip: randomUUID() }),
  ]);
  expect(errors.every((value) => value.status === 'rejected')).toBe(true);
  const privateError = (errors[0] as PromiseRejectedResult).reason;
  expect(privateError.code).toBe('PENDING_ORDER_LIMIT');
  expect(privateError.pendingOrders).toEqual([]);
  await expect(
    checkout(a, undefined, { ip, guestOrderToken: second.guestOrderToken! }),
  ).rejects.toMatchObject({ pendingOrders: [{ orderCode: second.orderCode, itemCount: 1 }] });
  const another = input(sku.id);
  await checkout(another, undefined, { ip });
  const unrelated = input(sku.id);
  await expect(checkout(unrelated, undefined, { ip })).rejects.toMatchObject({
    code: 'PENDING_ORDER_LIMIT',
    pendingOrders: [],
  });
});

it('shows a Member only its own pending summaries and blocks the third concurrent checkout', async () => {
  const sku = await variant();
  const user = await member();
  const body = input(sku.id, user);
  const results = await Promise.allSettled(
    Array.from({ length: 3 }, () => checkout(body, user, { ip: randomUUID() })),
  );
  expect(results.filter((v) => v.status === 'fulfilled')).toHaveLength(2);
  const failure = (results.find((v) => v.status === 'rejected') as PromiseRejectedResult).reason;
  expect(failure.code).toBe('PENDING_ORDER_LIMIT');
  expect(failure.pendingOrders).toHaveLength(2);
  expect(Object.keys(failure.pendingOrders[0]).sort()).toEqual([
    'expiresAt',
    'finalAmount',
    'itemCount',
    'orderCode',
  ]);
});

it('uses independent advisory locks instead of a global checkout lock', async () => {
  const a = await variant(),
    b = await variant();
  const first = input(a.id),
    second = input(b.id);
  let unlock!: () => void, ready!: () => void;
  const wait = new Promise<void>((resolve) => {
    ready = resolve;
  });
  const release = new Promise<void>((resolve) => {
    unlock = resolve;
  });
  const held = prisma.$transaction(
    async (tx) => {
      await lockCheckoutIdentities(
        tx,
        checkoutIdentities(null, first.customerPhone!, first.customerEmail).locks,
      );
      ready();
      await release;
    },
    { timeout: 15000 },
  );
  await wait;
  let settled = false;
  const blocked = checkout(first).finally(() => {
    settled = true;
  });
  try {
    const independent = await checkout(second);
    expect(independent.finalAmount).toBe(100000);
    expect(settled).toBe(false);
  } finally {
    unlock();
    await held;
    await blocked;
  }
});

it('requires checkout Turnstile for unverified Members and cancellation loops; cooldown lasts thirty minutes and a later PAID resets it', async () => {
  const sku = await variant();
  const user = await member({ emailVerifiedAt: null });
  env.TURNSTILE_SECRET_KEY = 'test';
  await expect(checkout(input(sku.id, user), user)).rejects.toMatchObject({
    code: 'TURNSTILE_REQUIRED',
  });
  vi.stubGlobal(
    'fetch',
    vi.fn().mockImplementation(
      async () =>
        new Response(
          JSON.stringify({
            success: true,
            hostname: new URL(env.CORS_ORIGIN.split(',')[0]!).hostname,
            action: 'checkout',
          }),
        ),
    ),
  );
  const accepted = await checkout(input(sku.id, user), user, { turnstileToken: 'valid' });
  expect(vi.mocked(fetch)).toHaveBeenCalledTimes(1);
  await selfCancel(accepted.orderCode, user);
  for (let i = 0; i < 2; i++) await rawOrder({ userId: user.id, status: 'CANCELLED_EXPIRED' });
  const verified = await prisma.user.update({
    where: { id: user.id },
    data: { emailVerifiedAt: new Date() },
  });
  await expect(checkout(input(sku.id, verified), verified)).rejects.toMatchObject({
    code: 'TURNSTILE_REQUIRED',
  });
  for (let i = 0; i < 2; i++) await rawOrder({ userId: user.id, status: 'CANCELLED_BY_USER' });
  await expect(
    checkout(input(sku.id, verified), verified, { turnstileToken: 'valid' }),
  ).rejects.toMatchObject({ code: 'CHECKOUT_COOLDOWN' });
  await prisma.order.updateMany({
    where: { id: { in: orderIds }, status: { in: ['CANCELLED_EXPIRED', 'CANCELLED_BY_USER'] } },
    data: { updatedAt: new Date(Date.now() - 31 * 60000) },
  });
  const afterCooldown = await checkout(input(sku.id, verified), verified, {
    turnstileToken: 'valid',
  });
  expect(afterCooldown.finalAmount).toBe(100000);
  await rawOrder({ userId: user.id, status: 'PAID', paymentStatus: 'PAID', paidAt: new Date() });
  expect((await checkout(input(sku.id, verified), verified)).finalAmount).toBe(100000);
});

it('prevents canonical voucher alias reuse and a second pending voucher reservation on the same IP', async () => {
  const sku = await variant(),
    v = await voucher();
  const first = input(sku.id);
  first.customerEmail = `a.b${randomUUID()}+one@googlemail.com`;
  const ip = randomUUID();
  await checkout({ ...first, voucherCode: v.code }, undefined, { ip });
  const another = input(sku.id);
  await expect(
    checkout({ ...another, voucherCode: v.code }, undefined, { ip }),
  ).rejects.toMatchObject({ code: 'VOUCHER_PENDING_LIMIT' });
  await prisma.voucher.update({ where: { id: v.id }, data: { perUserLimit: 1 } });
  await expect(
    quote({
      ...first,
      customerPhone: phone(),
      customerEmail: first.customerEmail.replace('+one@googlemail', '+two@gmail'),
      voucherCode: v.code,
    }),
  ).rejects.toMatchObject({ code: 'VOUCHER_INVALID_OR_EXPIRED' });
});

it('limits birthday benefits by VN calendar year and shop birthday period while excluding unpaid cancellations', async () => {
  const sku = await variant(),
    user = await member({ birthday: new Date('1990-01-01') });
  const now = new Date('2027-01-01T00:00:00+07:00');
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(now);
  const offer = {
    discountType: 'FIXED',
    discountValue: 10000,
    minOrderValue: 0,
    daysBefore: 2,
    daysAfter: 2,
  };
  const overrides = { birthdayUserOffer: offer as Prisma.JsonObject };
  await rawOrder({
    userId: user.id,
    discountSource: 'BIRTHDAY_USER_POINTS',
    status: 'COMPLETED',
    createdAt: new Date('2026-12-31T23:59:59+07:00'),
  });
  expect((await quote(input(sku.id, user), user, overrides)).discountSource).toBe('BIRTHDAY_USER');
  const used = await rawOrder({
    userId: user.id,
    discountSource: 'BIRTHDAY_USER',
    status: 'PAID',
    paymentStatus: 'PAID',
    createdAt: now,
  });
  expect((await quote(input(sku.id, user), user, overrides)).discountSource).toBeNull();
  await prisma.order.update({
    where: { id: used.id },
    data: { status: 'CANCELLED_BY_ADMIN', paymentStatus: 'UNPAID' },
  });
  expect((await quote(input(sku.id, user), user, overrides)).discountSource).toBe('BIRTHDAY_USER');
  const body = input(sku.id, user);
  await rawOrder({
    userId: user.id,
    customerEmail: user.email,
    canonicalEmail: canonicalEmail(user.email),
    discountSource: 'BIRTHDAY_SHOP_POINTS',
    status: 'PAID',
    paymentStatus: 'PAID',
    createdAt: new Date('2026-12-31T12:00:00+07:00'),
  });
  const shop = {
    birthdayShopOffer: offer as Prisma.JsonObject,
    shopBirthdayMonth: 1,
    shopBirthdayDay: 1,
  };
  expect((await quote(body, user, shop)).discountSource).toBeNull();
  expect(
    (
      await quote(body, user, {
        ...shop,
        birthdayShopOffer: { ...offer, perUserLimit: 2 } as Prisma.JsonObject,
      })
    ).discountSource,
  ).toBe('BIRTHDAY_SHOP');
});

it('bounds Guest tokens by creation plus24h, never renews GET tokens and rejects contact query auth', async () => {
  const row = await rawOrder();
  const lookup = await lookupOrder(row.orderCode, row.customerPhone);
  const token = lookup.guestOrderToken!;
  const claims = jwt.decode(token) as jwt.JwtPayload;
  expect(claims.maxExp).toBe(Math.floor(row.createdAt.getTime() / 1000) + 86400);
  expect((await getOrder(row.orderCode, undefined, token)).guestOrderToken).toBe(token);
  const app = createApp();
  lookupRateLimit.resetKey('::ffff:127.0.0.1');
  expect(
    (await request(app).get(`/api/v1/orders/${row.orderCode}?contact=${row.customerPhone}`)).status,
  ).toBe(404);
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(new Date(row.createdAt.getTime() + 24 * 3600_000 + 1000));
  expect((await lookupOrder(row.orderCode, row.customerPhone)).guestOrderToken).toBeNull();
  await expect(getOrder(row.orderCode, undefined, token)).rejects.toMatchObject({
    code: 'ORDER_LOOKUP_NOT_FOUND',
  });
});

it('limits invalid voucher attempts and Guest token GETs; cancel limit applies to Members and Guests', async () => {
  const sku = await variant();
  env.CLIENT_IP_SOURCE = 'railway';
  const ip = '198.51.100.145';
  voucherMissIpRateLimit.resetKey(ip);
  voucherMissUserRateLimit.resetKey(ip);
  lookupRateLimit.resetKey(ip);
  cancelRateLimit.resetKey(ip);
  const app = createApp(),
    body = input(sku.id);
  for (let i = 0; i < 10; i++)
    expect(
      (
        await request(app)
          .post('/api/v1/orders/preview')
          .set('x-real-ip', ip)
          .send({ ...body, voucherCode: 'INVALID' })
      ).status,
    ).toBe(400);
  expect(
    (await request(app).post('/api/v1/orders/preview').set('x-real-ip', ip).send(body)).status,
  ).toBe(429);
  const row = await rawOrder();
  const token = (await lookupOrder(row.orderCode, row.customerPhone)).guestOrderToken!;
  for (let i = 0; i < 10; i++)
    expect(
      (
        await request(app)
          .get(`/api/v1/orders/${row.orderCode}`)
          .set('x-real-ip', ip)
          .set('x-guest-order-token', token)
      ).status,
    ).toBe(200);
  expect(
    (
      await request(app)
        .get(`/api/v1/orders/${row.orderCode}`)
        .set('x-real-ip', ip)
        .set('x-guest-order-token', token)
    ).status,
  ).toBe(429);
  for (let i = 0; i < 5; i++)
    expect(
      (
        await request(app)
          .post(`/api/v1/orders/${row.orderCode}/cancel`)
          .set('x-real-ip', ip)
          .set('x-guest-order-token', token)
          .send({})
      ).status,
    ).not.toBe(429);
  expect(
    (
      await request(app)
        .post(`/api/v1/orders/${row.orderCode}/cancel`)
        .set('x-real-ip', ip)
        .send({})
    ).status,
  ).toBe(429);
  const user = await member();
  const own = await rawOrder({ userId: user.id });
  voucherMissUserRateLimit.resetKey(user.id);
  for (let i = 0; i < 10; i++) {
    const rejected = await request(app)
      .post('/api/v1/orders/preview')
      .set('x-real-ip', `198.51.100.${20 + i}`)
      .set('Authorization', `Bearer ${signAccessToken(user)}`)
      .send({ ...input(sku.id, user), voucherCode: 'INVALID' });
    expect(rejected.status).toBe(400);
  }
  expect(
    (
      await request(app)
        .post('/api/v1/orders/preview')
        .set('x-real-ip', '198.51.100.99')
        .set('Authorization', `Bearer ${signAccessToken(user)}`)
        .send(input(sku.id, user))
    ).status,
  ).toBe(429);
  cancelRateLimit.resetKey(user.id);
  for (let i = 0; i < 6; i++) {
    const res = await request(app)
      .post(`/api/v1/orders/${own.orderCode}/cancel`)
      .set('Authorization', `Bearer ${signAccessToken(user)}`)
      .send({});
    expect(res.status === 429).toBe(i === 5);
  }
});

it('accepts SEPay during grace, ignores wrong destinations and debounces unmatched alerts', async () => {
  const admin = await member({ role: 'ADMIN' });
  void admin;
  const grace = await rawOrder({ expiresAt: new Date(Date.now() - 90_000) });
  await handleSepay(payload(grace.orderCode));
  expect((await prisma.order.findUniqueOrThrow({ where: { id: grace.id } })).status).toBe('PAID');
  for (const wrong of ['accountNumber', 'gateway'] as const) {
    const data = { ...payload('WW123'), [wrong]: 'incorrect' };
    await handleSepay(data);
    const stored = await prisma.unmatchedPayment.findUniqueOrThrow({
      where: { sepayTxId: String(data.id) },
    });
    unmatchedIds.push(stored.id);
    expect(stored.status).toBe('IGNORED');
  }
  vi.mocked(mail.sendEmail).mockClear();
  for (let i = 0; i < 2; i++) {
    const data = payload(`WWBAD${i}`);
    await handleSepay(data);
    await handleSepay(data);
    const stored = await prisma.unmatchedPayment.findUniqueOrThrow({
      where: { sepayTxId: String(data.id) },
    });
    unmatchedIds.push(stored.id);
    expect(stored.status).toBe('UNMATCHED');
  }
  const alerts = vi.mocked(mail.sendEmail).mock.calls.filter(([type]) => type === 'SECURITY_ALERT');
  expect(alerts.filter(([, recipient]) => recipient === admin.email)).toHaveLength(1);
  for (const row of [
    await rawOrder({ orderCode: `WW${Date.now()}ZZZZZZZZ` }),
    await rawOrder({ expiresAt: new Date(Date.now() - 121_000) }),
  ]) {
    const transfer = payload(row.orderCode);
    await handleSepay(transfer);
    const stored = await prisma.unmatchedPayment.findUniqueOrThrow({
      where: { sepayTxId: String(transfer.id) },
    });
    unmatchedIds.push(stored.id);
    expect(stored.status).toBe('UNMATCHED');
    expect((await prisma.order.findUniqueOrThrow({ where: { id: row.id } })).status).toBe(
      'PENDING_PAYMENT',
    );
  }
});

it('rematches split transfers into expired orders, reholds stock/benefits once and rejects bad destinations', async () => {
  const sku = await variant(),
    user = await member({ availablePoints: 10000 }),
    admin = await member({ role: 'ADMIN' }),
    v = await voucher();
  const created = await checkout(
    { ...input(sku.id, user), voucherCode: v.code, redeemPoints: 5000 },
    user,
  );
  await prisma.order.update({
    where: { id: created.id },
    data: { expiresAt: new Date(Date.now() - 121_000) },
  });
  await releaseExpiredOrders();
  expect((await prisma.voucher.findUniqueOrThrow({ where: { id: v.id } })).usedCount).toBe(0);
  const a = await unmatched(created.orderCode, 40000),
    b = await unmatched(created.orderCode, 50000);
  expect(
    manualMatchSchema.safeParse({
      unmatchedPaymentIds: [a.id, b.id],
      orderCode: created.orderCode,
      reason: 'Split payment',
    }).success,
  ).toBe(true);
  const outcomes = await Promise.allSettled([
    matchUnmatched(admin, [b.id, a.id], created.orderCode, 'Split payment'),
    matchUnmatched(admin, [a.id, b.id], created.orderCode, 'Concurrent retry'),
  ]);
  expect(outcomes.filter((result) => result.status === 'fulfilled')).toHaveLength(1);
  expect(
    (outcomes.find((result) => result.status === 'rejected') as PromiseRejectedResult).reason.code,
  ).toBe('PAYMENT_ALREADY_RESOLVED');
  const matched = (
    outcomes.find((result) => result.status === 'fulfilled') as PromiseFulfilledResult<
      Awaited<ReturnType<typeof matchUnmatched>>
    >
  ).value;
  expect(matched.status).toBe('PAID');
  expect(
    (await prisma.productVariant.findUniqueOrThrow({ where: { id: sku.id } })).stockQuantity,
  ).toBe(199);
  expect((await prisma.user.findUniqueOrThrow({ where: { id: user.id } })).availablePoints).toBe(
    5000,
  );
  expect((await prisma.voucher.findUniqueOrThrow({ where: { id: v.id } })).usedCount).toBe(1);
  await expect(
    matchUnmatched(admin, [a.id, b.id], created.orderCode, 'Retry'),
  ).rejects.toMatchObject({ code: 'PAYMENT_ALREADY_RESOLVED' });
  expect(await prisma.paymentTransaction.count({ where: { orderId: created.id } })).toBe(2);
  const ignored = await unmatched(created.orderCode, 100000, false);
  await expect(
    matchUnmatched(admin, ignored.id, created.orderCode, 'Wrong bank'),
  ).rejects.toMatchObject({ code: 'PAYMENT_CANNOT_MATCH' });
});

it('rolls back point redemption, stock and transfer claims when expired rematch lacks inventory', async () => {
  const sku = await variant(),
    user = await member({ availablePoints: 10000 }),
    admin = await member({ role: 'ADMIN' });
  const row = await checkout({ ...input(sku.id, user), redeemPoints: 5000 }, user);
  await prisma.order.update({
    where: { id: row.id },
    data: { expiresAt: new Date(Date.now() - 121_000) },
  });
  await releaseExpiredOrders();
  await prisma.productVariant.update({ where: { id: sku.id }, data: { stockQuantity: 0 } });
  const p = await unmatched(row.orderCode, row.finalAmount);
  await expect(matchUnmatched(admin, p.id, row.orderCode, 'Late transfer')).rejects.toMatchObject({
    code: 'INSUFFICIENT_STOCK_FOR_REMATCH',
  });
  expect((await prisma.user.findUniqueOrThrow({ where: { id: user.id } })).availablePoints).toBe(
    10000,
  );
  expect((await prisma.unmatchedPayment.findUniqueOrThrow({ where: { id: p.id } })).status).toBe(
    'UNMATCHED',
  );
  expect(await prisma.paymentTransaction.count({ where: { orderId: row.id } })).toBe(0);
  await prisma.productVariant.update({ where: { id: sku.id }, data: { stockQuantity: 200 } });
  const next = await checkout({ ...input(sku.id, user), redeemPoints: 5000 }, user);
  await prisma.order.update({
    where: { id: next.id },
    data: { expiresAt: new Date(Date.now() - 121_000) },
  });
  await releaseExpiredOrders();
  await prisma.user.update({ where: { id: user.id }, data: { availablePoints: 0 } });
  const late = await unmatched(next.orderCode, next.finalAmount);
  await expect(
    matchUnmatched(admin, late.id, next.orderCode, 'Points spent elsewhere'),
  ).rejects.toMatchObject({ code: 'INSUFFICIENT_POINTS_FOR_REMATCH' });
  expect(
    (await prisma.productVariant.findUniqueOrThrow({ where: { id: sku.id } })).stockQuantity,
  ).toBe(200);
  expect((await prisma.unmatchedPayment.findUniqueOrThrow({ where: { id: late.id } })).status).toBe(
    'UNMATCHED',
  );
});

it('revokes lifetime points and VIP proportionally and restores shop-cancelled vouchers exactly once', async () => {
  const user = await member({ lifetimePoints: 10050, availablePoints: 1000, tier: 'VIP' }),
    admin = await member({ role: 'ADMIN' }),
    v = await voucher();
  const row = await rawOrder({
    userId: user.id,
    status: 'COMPLETED',
    paymentStatus: 'PAID',
    completedAt: new Date(),
  });
  await payment(row.id, 100000);
  await prisma.pointTransaction.create({
    data: { userId: user.id, orderId: row.id, type: 'EARN_ORDER', points: 100 },
  });
  await refundOrder(admin, row.id, 50000, randomUUID(), 'Partial');
  expect((await prisma.user.findUniqueOrThrow({ where: { id: user.id } })).lifetimePoints).toBe(
    10000,
  );
  const ref = randomUUID();
  await refundOrder(admin, row.id, 50000, ref, 'Full');
  await refundOrder(admin, row.id, 50000, ref, 'Retry');
  expect(await prisma.user.findUniqueOrThrow({ where: { id: user.id } })).toMatchObject({
    lifetimePoints: 9950,
    tier: 'STANDARD',
    availablePoints: 900,
  });
  const cancelled = await rawOrder({
    userId: user.id,
    status: 'PAID',
    paymentStatus: 'PAID',
    voucherId: v.id,
  });
  await payment(cancelled.id, 100000);
  await prisma.voucher.update({ where: { id: v.id }, data: { usedCount: 1, perUserLimit: 1 } });
  await cancelByAdmin(admin, cancelled.id, 'Shop cannot supply');
  const refund = randomUUID();
  await refundOrder(admin, cancelled.id, 100000, refund, 'Shop fault', true);
  await refundOrder(admin, cancelled.id, 100000, refund, 'Retry', true);
  expect((await prisma.voucher.findUniqueOrThrow({ where: { id: v.id } })).usedCount).toBe(0);
  expect(
    (await prisma.order.findUniqueOrThrow({ where: { id: cancelled.id } })).checkoutWarnings,
  ).toContain('VOUCHER_RESTORED');
  const sku = await variant();
  expect((await quote({ ...input(sku.id, user), voucherCode: v.code }, user)).discountSource).toBe(
    'VOUCHER',
  );
  const delivered = await rawOrder({
    status: 'COMPLETED',
    paymentStatus: 'PAID',
    voucherId: v.id,
    shippedAt: new Date(),
  });
  await payment(delivered.id, 100000);
  await prisma.voucher.update({ where: { id: v.id }, data: { usedCount: 1 } });
  await refundOrder(admin, delivered.id, 100000, randomUUID(), 'Customer return', true);
  expect((await prisma.voucher.findUniqueOrThrow({ where: { id: v.id } })).usedCount).toBe(1);
  expect(
    (await prisma.order.findUniqueOrThrow({ where: { id: delivered.id } })).checkoutWarnings,
  ).not.toContain('VOUCHER_RESTORED');
});

it('drains multiple expiration batches with grace and stops at one thousand per tick', async () => {
  const now = new Date();
  const rows = Array.from({ length: 1001 }, () => ({
    id: randomUUID(),
    orderCode: code(),
    customerName: 'Batch',
    customerPhone: phone(),
    province: 'HCM',
    district: '1',
    ward: '1',
    street: '1',
    shippingMethod: 'SPX_STANDARD' as const,
    subtotal: 10000,
    finalAmount: 10000,
    expiresAt: new Date(now.getTime() - 121000),
  }));
  orderIds.push(...rows.map((row) => row.id));
  await prisma.order.createMany({ data: rows });
  const grace = await rawOrder({ expiresAt: new Date(now.getTime() - 90000) });
  expect(await releaseExpiredOrders(now)).toBe(1000);
  expect((await prisma.order.findUniqueOrThrow({ where: { id: grace.id } })).status).toBe(
    'PENDING_PAYMENT',
  );
  expect(await releaseExpiredOrders(now)).toBe(1);
}, 120000);
