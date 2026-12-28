import { cleanupAuditLogs } from './helpers/audit-cleanup';
import { randomUUID } from 'node:crypto';
import request from 'supertest';
import jwt from 'jsonwebtoken';
import { describe, it, expect } from 'vitest';
import { prisma } from '../src/lib/prisma';
import { env } from '../src/config/env';
import { createApp } from '../src/app';
import { completeOrder } from '../src/services/loyalty.service';

describe('Loyalty and refund ledger', () => {
  it('TC-07: awards once, rechecks lifetime VIP on refunds, restores used points proportionally and never revokes excess-payment points', async () => {
    const suffix = randomUUID();
    const member = await prisma.user.create({
      data: { email: `loyalty-${suffix}@example.com`, fullName: 'Member', lifetimePoints: 9500 },
    });
    const staff = await prisma.user.create({
      data: { email: `staff-${suffix}@example.com`, fullName: 'Staff', role: 'STAFF' },
    });
    const admin = await prisma.user.create({
      data: { email: `admin-${suffix}@example.com`, fullName: 'Admin', role: 'ADMIN' },
    });
    const order = await prisma.order.create({
      data: {
        orderCode: `WW${Date.now()}`,
        userId: member.id,
        customerName: 'Member',
        customerPhone: '0909123456',
        province: 'HCM',
        district: '1',
        ward: '1',
        street: '1',
        shippingMethod: 'SPX_STANDARD',
        status: 'SHIPPING',
        paymentStatus: 'PAID',
        subtotal: 600000,
        finalAmount: 500000,
        discountAmount: 100000,
        discountSource: 'POINTS',
        pointsUsed: 100000,
        expiresAt: new Date(),
      },
    });
    await prisma.paymentTransaction.create({
      data: {
        orderId: order.id,
        sepayTxId: suffix,
        amount: 600000,
        content: order.orderCode,
        rawPayload: {},
        paidAt: new Date(),
      },
    });
    await prisma.pointTransaction.create({
      data: { userId: member.id, orderId: order.id, type: 'REDEEM_ORDER', points: -100000 },
    });
    const app = createApp();
    const token = jwt.sign({ tokenVersion: 0 }, env.JWT_ACCESS_SECRET, { subject: admin.id });
    const refund = (amount: number, reference: string) =>
      request(app)
        .post(`/api/v1/admin/orders/${order.id}/refund`)
        .set('Authorization', `Bearer ${token}`)
        .send({ amount, refundReferenceId: reference, reason: 'Refund approved by owner' });
    try {
      await Promise.all([completeOrder(order.id, staff), completeOrder(order.id, staff)]);
      let user = await prisma.user.findUniqueOrThrow({ where: { id: member.id } });
      expect(user.availablePoints).toBe(500);
      expect(user.lifetimePoints).toBe(10000);
      expect(user.tier).toBe('VIP');
      expect(
        await prisma.pointTransaction.count({ where: { orderId: order.id, type: 'EARN_ORDER' } }),
      ).toBe(1);
      expect((await refund(100000, `partial-${suffix}`)).status).toBe(200);
      expect((await refund(100000, `partial-${suffix}`)).status).toBe(200);
      user = await prisma.user.findUniqueOrThrow({ where: { id: member.id } });
      expect(user.availablePoints).toBe(500);
      expect(
        await prisma.pointTransaction.count({
          where: { orderId: order.id, type: 'REVOKE_REFUND' },
        }),
      ).toBe(0);
      expect((await refund(100001, `product-partial-${suffix}`)).status).toBe(200);
      expect(
        (await prisma.user.findUniqueOrThrow({ where: { id: member.id } })).availablePoints,
      ).toBe(20399);
      expect((await refund(399999, `full-${suffix}`)).status).toBe(200);
      user = await prisma.user.findUniqueOrThrow({ where: { id: member.id } });
      expect(user.availablePoints).toBe(100000);
      expect(user.lifetimePoints).toBe(9500);
      expect(user.tier).toBe('STANDARD');
      expect(
        (
          await prisma.pointTransaction.aggregate({
            where: { orderId: order.id, type: 'REVOKE_REFUND' },
            _sum: { points: true },
          })
        )._sum.points,
      ).toBe(-500);
      expect(await prisma.refundRecord.count({ where: { orderId: order.id } })).toBe(3);
      expect((await refund(1, `extra-${suffix}`)).status).toBe(400);
    } finally {
      await prisma.refundRecord.deleteMany({ where: { orderId: order.id } });
      await prisma.paymentTransaction.deleteMany({ where: { orderId: order.id } });
      await prisma.pointTransaction.deleteMany({ where: { userId: member.id } });
      await cleanupAuditLogs({ actorId: { in: [admin.id, staff.id] } });
      await prisma.order.delete({ where: { id: order.id } });
      await prisma.user.deleteMany({ where: { id: { in: [member.id, admin.id, staff.id] } } });
    }
  });
});
