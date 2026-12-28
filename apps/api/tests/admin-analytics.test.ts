import { cleanupAuditLogs } from './helpers/audit-cleanup';
import { randomUUID, randomInt } from 'node:crypto';
import request from 'supertest';
import jwt from 'jsonwebtoken';
import { beforeAll, afterAll, it, expect, vi } from 'vitest';
import { createApp } from '../src/app';
import { prisma } from '../src/lib/prisma';
import { env } from '../src/config/env';
import { analyticsPeriod } from '../src/services/analytics.service';

const app = createApp();
const suffix = randomUUID();
const users: string[] = [],
  products: string[] = [],
  orders: string[] = [];
const auth = (id = users[0]!) => ({
  Authorization: `Bearer ${jwt.sign({ sub: id, tokenVersion: 0 }, env.JWT_ACCESS_SECRET)}`,
});
const read = (range = '7d') =>
  request(app).get(`/api/v1/admin/analytics?range=${range}`).set(auth());
const now = new Date('2042-03-01T17:30:00Z');
const period = analyticsPeriod('7d', now);
const variants: string[] = [];
beforeAll(async () => {
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(now);
  for (const role of ['ADMIN', 'STAFF', 'MEMBER'] as const) {
    const user = await prisma.user.create({
      data: { email: `analytics-${role}-${suffix}@example.test`, fullName: role, role },
    });
    users.push(user.id);
  }
  const category = await prisma.category.upsert({
    where: { code: 'TAROT' },
    create: { code: 'TAROT', slug: `tarot-${suffix}` },
    update: {},
  });
  for (let i = 0; i < 7; i++) {
    const product = await prisma.product.create({
      data: {
        titleVi: `Deck ${i}`,
        titleEn: `English ${i}`,
        categoryId: category.id,
        slug: `analytics-${i}-${suffix}`,
        variants: {
          create: {
            sku: `analytics-${i}-${suffix}`,
            slug: 'standard',
            nameVi: 'Standard',
            price: 999999,
            stockQuantity: i,
            lowStockThreshold: 2,
          },
        },
      },
      include: { variants: true },
    });
    products.push(product.id);
    variants.push(product.variants[0]!.id);
  }
});
afterAll(async () => {
  vi.useRealTimers();
  await cleanupAuditLogs({ actorId: { in: users } });
  await prisma.refundRecord.deleteMany({ where: { orderId: { in: orders } } });
  await prisma.paymentTransaction.deleteMany({ where: { orderId: { in: orders } } });
  await prisma.order.deleteMany({ where: { id: { in: orders } } });
  await prisma.product.deleteMany({ where: { id: { in: products } } });
  await prisma.user.deleteMany({ where: { id: { in: users } } });
});
it('requires authentication and ADMIN role, including validation failures', async () => {
  expect((await request(app).get('/api/v1/admin/analytics')).status).toBe(401);
  for (const id of users.slice(1))
    expect(
      (await request(app).get('/api/v1/admin/analytics?range=invalid').set(auth(id))).status,
    ).toBe(403);
});
it('defaults to 30d and rejects invalid, repeated and extra query values', async () => {
  const response = await request(app).get('/api/v1/admin/analytics').set(auth());
  expect(response.status).toBe(200);
  expect(response.body.data.range).toBe('30d');
  for (const query of ['range=1d', 'range=', 'range=7d&range=30d', 'range=7d&extra=1']) {
    expect((await request(app).get(`/api/v1/admin/analytics?${query}`).set(auth())).status).toBe(
      400,
    );
  }
});
it.each([
  ['7d', 7],
  ['30d', 30],
  ['90d', 90],
  ['12m', 12],
])('fills every empty bucket for %s', async (range, count) => {
  const response = await read(String(range));
  expect(response.status).toBe(200);
  const data = response.body.data;
  expect(data.revenueSeries).toHaveLength(count);
  expect(
    data.revenueSeries.every(
      (row: { netRevenue: number; netBankCash: number; orderCount: number }) =>
        row.netRevenue === 0 && row.netBankCash === 0 && row.orderCount === 0,
    ),
  ).toBe(true);
  expect(Object.values(data.comparison).every((value) => value === null)).toBe(true);
  expect(data.topProducts).toEqual([]);
});
it('uses Vietnam midnight and calendar months across leap years', () => {
  expect(period.start.toISOString()).toBe('2042-02-23T17:00:00.000Z');
  expect(period.end.toISOString()).toBe('2042-03-02T17:00:00.000Z');
  expect(period.buckets.at(-1)).toBe('2042-03-02');
  const leap = analyticsPeriod('12m', new Date('2040-02-29T10:00:00Z'));
  expect(leap.buckets).toHaveLength(12);
  expect(leap.buckets[0]).toBe('2039-03');
  expect(leap.buckets.at(-1)).toBe('2040-02');
  expect(leap.end.toISOString()).toBe('2040-02-29T17:00:00.000Z');
});
it('matches snapshots after a real webhook, excess payment, partial and full refunds without repricing', async () => {
  const createOrder = async (createdAt: Date, code: string, finalAmount: number) => {
    const row = await prisma.order.create({
      data: {
        orderCode: code,
        customerName: 'Analytics',
        customerPhone: '0909123456',
        province: 'HCM',
        district: '1',
        ward: '1',
        street: '1',
        shippingMethod: 'SPX_STANDARD',
        subtotal: 100000,
        finalAmount,
        createdAt,
        expiresAt: new Date(now.getTime() + 600000),
      },
    });
    orders.push(row.id);
    return row;
  };
  const prior = await createOrder(new Date(period.start.getTime() - 1), `AP${suffix}`, 50000);
  await prisma.paymentTransaction.create({
    data: {
      orderId: prior.id,
      sepayTxId: `prior-${suffix}`,
      amount: 50000,
      content: '',
      rawPayload: {},
      paidAt: now,
    },
  });
  const code = `WW${now.getTime()}${randomUUID().slice(0, 8).toUpperCase()}`;
  const current = await createOrder(period.start, code, 90001);
  await prisma.orderItem.createMany({
    data: [
      {
        orderId: current.id,
        variantId: variants[0]!,
        productTitle: 'Old A',
        variantName: 'Old',
        unitPrice: 60000,
        quantity: 1,
        stockModeAtBuy: 'IN_STOCK',
      },
      {
        orderId: current.id,
        variantId: variants[1]!,
        productTitle: 'Old B',
        variantName: 'Old',
        unitPrice: 40000,
        quantity: 1,
        stockModeAtBuy: 'IN_STOCK',
        comboId: randomUUID(),
      },
    ],
  });
  const payload = {
    id: randomInt(100000000, 999999999),
    gateway: env.SEPAY_BANK_CODE,
    accountNumber: env.SEPAY_ACCOUNT_NUMBER,
    transactionDate: '2042-03-02 00:30:00',
    content: code,
    transferType: 'in',
    transferAmount: 120000,
    accumulated: 0,
    referenceCode: suffix,
    description: '',
  };
  const pay = () =>
    request(app)
      .post('/api/v1/webhooks/sepay')
      .set('Authorization', `Apikey ${env.SEPAY_WEBHOOK_SECRET}`)
      .send(payload);
  expect((await pay()).status).toBe(200);
  expect((await pay()).status).toBe(200);
  let data = (await read()).body.data;
  expect(data.summary).toMatchObject({
    netRevenue: 90001,
    netBankCash: 120000,
    totalOrders: 1,
    averageOrderValue: 90001,
  });
  expect(data.comparison.netRevenue).toBe(80);
  expect(data.revenueSeries[0]).toMatchObject({
    netRevenue: 90001,
    netBankCash: 120000,
    orderCount: 1,
  });
  expect(
    data.revenueByCategory.reduce(
      (total: number, row: { revenue: number }) => total + row.revenue,
      0,
    ),
  ).toBe(90001);
  const refund = (amount: number, ref: string) =>
    request(app)
      .post(`/api/v1/admin/orders/${current.id}/refund`)
      .set(auth())
      .send({ amount, refundReferenceId: `${ref}-${suffix}`, reason: 'Verified refund' });
  expect((await refund(30000, 'partial')).status).toBe(200);
  data = (await read()).body.data;
  expect(data.summary).toMatchObject({
    netRevenue: 90000,
    netBankCash: 90000,
    refundedOrders: 1,
    averageOrderValue: 90000,
  });
  expect(
    data.revenueByCategory.find((row: { category: string }) => row.category === 'TAROT'),
  ).toMatchObject({ revenue: 54000, unitsSold: 1 });
  expect(
    data.revenueByCategory.find((row: { category: string }) => row.category === 'COMBO'),
  ).toMatchObject({ revenue: 36000, unitsSold: 1 });
  expect(
    data.topProducts.find((row: { productId: string }) => row.productId === products[0]),
  ).toMatchObject({ revenue: 54000, currentStock: 0, lowStock: true });
  expect((await refund(90000, 'full')).status).toBe(200);
  data = (await read()).body.data;
  expect(data.summary).toMatchObject({
    netRevenue: 0,
    netBankCash: 0,
    refundedOrders: 1,
    averageOrderValue: 0,
  });
  expect(data.topProducts).toEqual([]);
  expect(
    data.ordersByStatus.find((row: { status: string }) => row.status === 'CANCELLED_REFUNDED'),
  ).toMatchObject({ orderCount: 1, totalAmount: 90001 });
  expect((await prisma.order.findUniqueOrThrow({ where: { id: current.id } })).finalAmount).toBe(
    90001,
  );
});
it('returns exactly six leaders, groups statuses and sums active variant stock without duplicating revenue', async () => {
  const states = [
    'PENDING_PAYMENT',
    'PENDING_RECONCILE',
    'PAID',
    'CONFIRMED',
    'WAITING_RESTOCK',
    'PACKING',
    'SHIPPING',
    'COMPLETED',
    'CANCELLED_BY_USER',
    'CANCELLED_EXPIRED',
    'CANCELLED_BY_ADMIN',
  ] as const;
  for (const [index, status] of states.entries()) {
    const row = await prisma.order.create({
      data: {
        orderCode: `AS${index}${suffix}`,
        customerName: 'Status',
        customerPhone: '0909123456',
        province: 'HCM',
        district: '1',
        ward: '1',
        street: '1',
        shippingMethod: 'SPX_STANDARD',
        subtotal: 101,
        finalAmount: 101,
        status,
        paymentStatus: 'PAID',
        createdAt: now,
        expiresAt: now,
        items: {
          create: {
            variantId: variants[index % 7]!,
            productTitle: 'Snapshot',
            variantName: 'Snapshot',
            unitPrice: 101,
            quantity: index + 1,
            stockModeAtBuy: 'IN_STOCK',
          },
        },
        payments: {
          create: {
            sepayTxId: `as-${index}-${suffix}`,
            amount: 101,
            content: '',
            rawPayload: {},
            paidAt: now,
          },
        },
      },
    });
    orders.push(row.id);
  }
  const res = await read();
  expect(res.status).toBe(200);
  const data = res.body.data;
  expect(data.summary).toMatchObject({
    totalOrders: 12,
    completedOrders: 1,
    cancelledOrders: 3,
    refundedOrders: 1,
    netRevenue: 1111,
    averageOrderValue: 101,
  });
  expect(data.topProducts).toHaveLength(6);
  expect(data.ordersByStatus.map((row: { orderCount: number }) => row.orderCount)).toEqual([
    2, 4, 1, 1, 4,
  ]);
  expect(
    data.revenueSeries.reduce(
      (sum: number, row: { netRevenue: number }) => sum + row.netRevenue,
      0,
    ),
  ).toBe(1111);
  expect(data.revenueByCategory.map((row: { category: string }) => row.category)).toEqual([
    'TAROT',
    'ORACLE',
    'LENORMAND',
    'COMBO',
    'OTHER',
  ]);
  expect(
    data.revenueByCategory.reduce((sum: number, row: { revenue: number }) => sum + row.revenue, 0),
  ).toBe(1111);
  expect(data.topProducts[0].unitsSold).toBeGreaterThanOrEqual(data.topProducts[1].unitsSold);
});
it('supports calendar year history, custom date ranges, availableYears and rejects conflicting queries', async () => {
  const pastOrder = await prisma.order.create({
    data: {
      orderCode: `AY2040${suffix}`,
      customerName: 'History',
      customerPhone: '0909123456',
      province: 'HCM',
      district: '1',
      ward: '1',
      street: '1',
      shippingMethod: 'SPX_STANDARD',
      subtotal: 250000,
      finalAmount: 250000,
      status: 'COMPLETED',
      paymentStatus: 'PAID',
      createdAt: new Date('2040-06-15T05:00:00Z'),
      expiresAt: new Date('2040-06-15T05:10:00Z'),
      items: {
        create: {
          variantId: variants[0]!,
          productTitle: 'Past',
          variantName: 'Past',
          unitPrice: 250000,
          quantity: 1,
          stockModeAtBuy: 'IN_STOCK',
        },
      },
      payments: {
        create: {
          sepayTxId: `ay-2040-${suffix}`,
          amount: 250000,
          content: '',
          rawPayload: {},
          paidAt: new Date('2040-06-15T05:05:00Z'),
        },
      },
    },
  });
  orders.push(pastOrder.id);

  const y2040 = await request(app).get('/api/v1/admin/analytics?year=2040').set(auth());
  expect(y2040.status).toBe(200);
  expect(y2040.body.data.range).toBe('year');
  expect(y2040.body.data.year).toBe(2040);
  expect(y2040.body.data.granularity).toBe('month');
  expect(y2040.body.data.revenueSeries).toHaveLength(12);
  expect(y2040.body.data.revenueSeries[5]).toMatchObject({
    bucket: '2040-06',
    netRevenue: 250000,
    orderCount: 1,
  });
  expect(y2040.body.data.availableYears).toContain(2040);
  expect(y2040.body.data.availableYears).toContain(2042);

  const customDaily = await request(app)
    .get('/api/v1/admin/analytics?from=2040-06-10&to=2040-06-20')
    .set(auth());
  expect(customDaily.status).toBe(200);
  expect(customDaily.body.data.range).toBe('custom');
  expect(customDaily.body.data.granularity).toBe('day');
  expect(customDaily.body.data.revenueSeries).toHaveLength(11);
  expect(customDaily.body.data.summary.netRevenue).toBe(250000);

  const customMonthly = await request(app)
    .get('/api/v1/admin/analytics?from=2040-01-01&to=2040-12-31')
    .set(auth());
  expect(customMonthly.status).toBe(200);
  expect(customMonthly.body.data.granularity).toBe('month');
  expect(customMonthly.body.data.revenueSeries).toHaveLength(12);
  expect(customMonthly.body.data.summary.netRevenue).toBe(250000);

  for (const bad of [
    'year=1999',
    'year=2040&range=7d',
    'from=2040-06-20',
    'from=2040-06-20&to=2040-06-10',
    'from=2035-01-01&to=2041-01-01',
    'from=2040-02-30&to=2040-03-01',
  ]) {
    expect((await request(app).get(`/api/v1/admin/analytics?${bad}`).set(auth())).status).toBe(400);
  }
});
