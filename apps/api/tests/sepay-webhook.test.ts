import { cleanupAuditLogs } from './helpers/audit-cleanup';
import { randomInt, randomUUID } from 'node:crypto';
import request from 'supertest';
import jwt from 'jsonwebtoken';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createApp } from '../src/app';
import { prisma } from '../src/lib/prisma';
import { env } from '../src/config/env';

const app = createApp();
const suffix = randomUUID();
const orderCode = `WW${Date.now()}${suffix.slice(0, 8).toUpperCase()}`;
const txBase = Date.now() * 1000 + randomInt(0, 900);
const txIds = Array.from({ length: 8 }, (_, index) => txBase + index);
const payload = (id: number, content = `Thanh toan ${orderCode}`, amount = 500000) => ({
  id,
  gateway: env.SEPAY_BANK_CODE,
  transactionDate: '2026-12-08 12:00:00',
  accountNumber: env.SEPAY_ACCOUNT_NUMBER,
  code: null,
  content,
  transferType: 'in',
  transferAmount: amount,
  accumulated: 0,
  subAccount: null,
  referenceCode: `REF-${id}`,
  description: '',
});
const send = (body: object) =>
  request(app)
    .post('/api/v1/webhooks/sepay')
    .set('Authorization', `Apikey ${env.SEPAY_WEBHOOK_SECRET}`)
    .send(body);
describe('SEPay webhook', () => {
  beforeAll(async () => {
    await prisma.order.create({
      data: {
        orderCode,
        customerName: 'Webhook test',
        customerEmail: `${suffix}@example.com`,
        customerPhone: '0909123456',
        province: 'TP. Hồ Chí Minh',
        district: '1',
        ward: '1',
        street: '1',
        shippingMethod: 'SPX_STANDARD',
        subtotal: 500000,
        finalAmount: 500000,
        expiresAt: new Date(Date.now() + 600000),
      },
    });
  });
  afterAll(async () => {
    await prisma.paymentTransaction.deleteMany({ where: { sepayTxId: { in: txIds.map(String) } } });
    await prisma.unmatchedPayment.deleteMany({ where: { sepayTxId: { in: txIds.map(String) } } });
    await prisma.order.deleteMany({ where: { orderCode } });
  });
  it('rejects invalid credentials before processing a transaction', async () => {
    const res = await request(app)
      .post('/api/v1/webhooks/sepay')
      .set('Authorization', 'Apikey invalid')
      .send(payload(txIds[0]!));
    expect(res.status).toBe(401);
    expect(await prisma.paymentTransaction.count({ where: { sepayTxId: String(txIds[0]) } })).toBe(
      0,
    );
  });
  it('TC-04: accepts actual SEPay payload and serial/concurrent retries credit exactly once', async () => {
    const body = payload(txIds[1]!);
    const first = await send(body);
    expect(first.status).toBe(200);
    expect(first.body.success).toBe(true);
    const results = await Promise.all([send(body), send(body), send(body)]);
    expect(results.map((r) => r.status)).toEqual([200, 200, 200]);
    const order = await prisma.order.findUniqueOrThrow({
      where: { orderCode },
      include: { payments: true },
    });
    expect(order.status).toBe('PAID');
    expect(order.payments).toHaveLength(1);
    expect(order.payments[0]?.amount).toBe(500000);
  });
  it('TC-05: unknown memo creates one unmatched entry even under concurrent retries', async () => {
    const body = payload(txIds[2]!, 'Khong co ma don hop le');
    const results = await Promise.all([send(body), send(body)]);
    expect(results.map((r) => r.status)).toEqual([200, 200]);
    expect(
      await prisma.unmatchedPayment.count({
        where: { sepayTxId: String(txIds[2]), status: 'UNMATCHED' },
      }),
    ).toBe(1);
    expect(await prisma.paymentTransaction.count({ where: { sepayTxId: String(txIds[2]) } })).toBe(
      0,
    );
  });
  it('does not credit outgoing transfers or credit an already-paid order again', async () => {
    expect((await send({ ...payload(txIds[3]!), transferType: 'out' })).status).toBe(200);
    expect(await prisma.paymentTransaction.count({ where: { sepayTxId: String(txIds[3]) } })).toBe(
      0,
    );
    expect((await send(payload(txIds[4]!))).status).toBe(200);
    expect(await prisma.paymentTransaction.count({ where: { order: { orderCode } } })).toBe(1);
    expect(await prisma.unmatchedPayment.count({ where: { sepayTxId: String(txIds[4]) } })).toBe(1);
  });
  it('keeps late/underpaid transfers unmatched and permits only an audited eligible manual match', async () => {
    const admin = await prisma.user.create({
      data: { email: `manual-${suffix}@example.com`, fullName: 'Admin', role: 'ADMIN' },
    });
    const pending = await prisma.order.create({
      data: {
        orderCode: `${orderCode}A`,
        customerName: 'Manual',
        customerPhone: '0909123456',
        province: 'HCM',
        district: '1',
        ward: '1',
        street: '1',
        shippingMethod: 'SPX_STANDARD',
        subtotal: 500000,
        finalAmount: 500000,
        expiresAt: new Date(Date.now() + 600000),
      },
    });
    const expired = await prisma.order.create({
      data: {
        orderCode: `${orderCode}B`,
        customerName: 'Late',
        customerPhone: '0909123456',
        province: 'HCM',
        district: '1',
        ward: '1',
        street: '1',
        shippingMethod: 'SPX_STANDARD',
        subtotal: 500000,
        finalAmount: 500000,
        expiresAt: new Date(Date.now() - 1000),
        status: 'CANCELLED_EXPIRED',
      },
    });
    const token = jwt.sign({ tokenVersion: 0 }, env.JWT_ACCESS_SECRET, { subject: admin.id });
    const match = (id: string, code: string) =>
      request(app)
        .post('/api/v1/admin/sepay/unmatched')
        .set('Authorization', `Bearer ${token}`)
        .send({ unmatchedPaymentId: id, orderCode: code, reason: 'Owner verified transfer' });
    try {
      expect((await send(payload(txIds[5]!, pending.orderCode, 1))).status).toBe(200);
      const short = await prisma.unmatchedPayment.findUniqueOrThrow({
        where: { sepayTxId: String(txIds[5]) },
      });
      expect((await match(short.id, pending.orderCode)).status).toBe(400);
      expect((await send(payload(txIds[6]!, expired.orderCode))).status).toBe(200);
      expect((await prisma.order.findUniqueOrThrow({ where: { id: expired.id } })).status).toBe(
        'CANCELLED_EXPIRED',
      );
      expect((await send(payload(txIds[7]!, 'Khong co ma don'))).status).toBe(200);
      const unmatched = await prisma.unmatchedPayment.findUniqueOrThrow({
        where: { sepayTxId: String(txIds[7]) },
      });
      const late = await prisma.unmatchedPayment.findUniqueOrThrow({
        where: { sepayTxId: String(txIds[6]) },
      });
      expect((await match(late.id, expired.orderCode)).status).toBe(200);
      expect(await prisma.paymentTransaction.count({ where: { orderId: expired.id } })).toBe(1);
      expect((await match(unmatched.id, pending.orderCode)).status).toBe(200);
      expect((await match(unmatched.id, pending.orderCode)).status).toBe(409);
      expect(await prisma.paymentTransaction.count({ where: { orderId: pending.id } })).toBe(1);
      expect(
        await prisma.auditLog.count({ where: { actorId: admin.id, action: 'SEPAY_MANUAL_MATCH' } }),
      ).toBe(2);
    } finally {
      await prisma.paymentTransaction.deleteMany({
        where: { orderId: { in: [pending.id, expired.id] } },
      });
      await prisma.order.deleteMany({ where: { id: { in: [pending.id, expired.id] } } });
      await cleanupAuditLogs({ actorId: admin.id });
      await prisma.user.delete({ where: { id: admin.id } });
    }
  });
});
