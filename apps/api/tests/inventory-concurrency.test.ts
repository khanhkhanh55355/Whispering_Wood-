import { cleanupAuditLogs } from './helpers/audit-cleanup';
import { randomUUID } from 'node:crypto';
import request from 'supertest';
import jwt from 'jsonwebtoken';
import { describe, it, expect } from 'vitest';
import { createApp } from '../src/app';
import { prisma } from '../src/lib/prisma';
import { env } from '../src/config/env';
import { releaseExpiredOrders } from '../src/jobs/release-expired-orders.job';
import { selfCancel } from '../src/services/orders.service';

describe('Inventory Concurrency, Expiration & Combo (TC-02, TC-03, TC-08)', () => {
  it('TC-08: checks out an ORDER bundle when its component stock is below bundle quantity and preserves exact combo money', async () => {
    const suffix = randomUUID();
    const category = await prisma.category.upsert({
      where: { code: 'TAROT' },
      update: {},
      create: { code: 'TAROT', slug: 'tarot' },
    });
    const product = await prisma.product.create({
      data: {
        categoryId: category.id,
        slug: suffix,
        titleVi: 'Combo',
        titleEn: 'Combo',
        isPublished: true,
        variants: {
          create: {
            sku: suffix,
            slug: 'a',
            nameVi: 'A',
            price: 300000,
            stockQuantity: 1,
            allowOrder: true,
            etaText: '7 ngày',
          },
        },
      },
      include: { variants: true },
    });
    const variant = product.variants[0]!;
    const combo = await prisma.combo.create({
      data: {
        slug: suffix,
        titleVi: 'Combo',
        comboPrice: 500001,
        isPublished: true,
        items: { create: { variantId: variant.id, quantity: 2 } },
      },
    });
    const member = await prisma.user.create({
      data: { email: `bundle-${suffix}@example.com`, fullName: 'Member' },
    });
    const auth = {
      Authorization: `Bearer ${jwt.sign({ tokenVersion: 0 }, env.JWT_ACCESS_SECRET, { subject: member.id })}`,
    };
    const body = {
      customerName: 'Bundle test',
      customerEmail: `${suffix}@example.com`,
      customerPhone: '0909123456',
      province: 'HCM',
      district: '1',
      ward: '1',
      street: '1',
      acceptedPolicy: true,
      shippingMethod: 'SPX_STANDARD',
      items: [{ comboId: combo.id, quantity: 1 }],
    };
    const app = createApp();
    try {
      expect((await request(app).post('/api/v1/orders').send(body)).status).toBe(403);
      const result = await request(app).post('/api/v1/orders').set(auth).send(body);
      expect(result.status).toBe(201);
      expect(result.body.data.hasOrderItem).toBe(true);
      expect(result.body.data.expectedEtaText).toContain('7 ngày');
      expect(
        result.body.data.items.reduce(
          (total: number, item: { unitPrice: number; quantity: number }) =>
            total + item.unitPrice * item.quantity,
          0,
        ),
      ).toBe(500001);
      expect(
        result.body.data.items.every(
          (item: { stockModeAtBuy: string }) => item.stockModeAtBuy === 'ORDER',
        ),
      ).toBe(true);
      expect(
        (await prisma.productVariant.findUniqueOrThrow({ where: { id: variant.id } }))
          .stockQuantity,
      ).toBe(1);
      await selfCancel(result.body.data.orderCode, member);
      await prisma.productVariant.update({ where: { id: variant.id }, data: { stockQuantity: 3 } });
      const overlap = await request(app)
        .post('/api/v1/orders')
        .set(auth)
        .send({
          ...body,
          items: [
            { comboId: combo.id, quantity: 1 },
            { variantId: variant.id, quantity: 2 },
          ],
        });
      expect(overlap.status).toBe(409);
      expect(
        (await prisma.productVariant.findUniqueOrThrow({ where: { id: variant.id } }))
          .stockQuantity,
      ).toBe(3);
      await prisma.productVariant.update({
        where: { id: variant.id },
        data: { stockQuantity: 1, allowOrder: false },
      });
      const preorder = await prisma.productVariant.create({
        data: {
          productId: product.id,
          sku: `${suffix}-pre`,
          slug: 'pre',
          nameVi: 'Pre-order',
          price: 200000,
          isPreOrder: true,
          etaText: '14 ngày',
        },
      });
      await prisma.comboItem.create({
        data: { comboId: combo.id, variantId: preorder.id, quantity: 1 },
      });
      expect(
        (await request(app).get(`/api/v1/combos/${suffix}`)).body.data.effectiveStockMode,
      ).toBe('OUT_OF_STOCK');
      expect((await request(app).post('/api/v1/orders').set(auth).send(body)).status).toBe(409);
      await prisma.productVariant.update({ where: { id: variant.id }, data: { stockQuantity: 2 } });
      expect(
        (await request(app).get(`/api/v1/combos/${suffix}`)).body.data.effectiveStockMode,
      ).toBe('PRE_ORDER');
      expect((await request(app).post('/api/v1/orders').set(auth).send(body)).status).toBe(201);
      expect(
        (await prisma.productVariant.findUniqueOrThrow({ where: { id: variant.id } }))
          .stockQuantity,
      ).toBe(0);
      expect(
        (
          await request(app)
            .post('/api/v1/orders')
            .set(auth)
            .send({ ...body, items: [{ comboId: combo.id, quantity: 2 }] })
        ).status,
      ).toBe(409);
      expect(
        (
          await request(app)
            .post('/api/v1/orders')
            .set(auth)
            .send({
              ...body,
              items: [
                { comboId: combo.id, quantity: 1 },
                { variantId: variant.id, quantity: 1 },
              ],
            })
        ).status,
      ).toBe(409);
    } finally {
      await prisma.order.deleteMany({ where: { customerEmail: body.customerEmail } });
      await prisma.combo.delete({ where: { id: combo.id } });
      await prisma.product.delete({ where: { id: product.id } });
      await prisma.user.delete({ where: { id: member.id } });
    }
  });
  for (const expires of [false, true])
    it(
      expires
        ? 'TC-03: releases expired reservations exactly once'
        : 'TC-02: prevents overselling and aggregates duplicate items',
      async () => {
        const suffix = randomUUID();
        const category = await prisma.category.upsert({
          where: { code: 'TAROT' },
          update: {},
          create: { code: 'TAROT', slug: 'tarot' },
        });
        const product = await prisma.product.create({
          data: {
            categoryId: category.id,
            slug: `reserve-${suffix}`,
            titleEn: 'Deck',
            titleVi: 'Bài',
            isPublished: true,
            variants: {
              create: { sku: suffix, slug: 'a', nameVi: 'A', price: 500000, stockQuantity: 1 },
            },
          },
          include: { variants: true },
        });
        const variantId = product.variants[0]!.id;
        const email = `${suffix}@example.com`;
        const body = {
          customerName: 'Stock test',
          customerEmail: email,
          customerPhone: '0909123456',
          province: 'TP. Hồ Chí Minh',
          district: '1',
          ward: '1',
          street: '1',
          shippingMethod: 'SPX_STANDARD',
          acceptedPolicy: true,
          items: [{ variantId, quantity: 1 }],
        };
        const app = createApp();
        try {
          if (!expires) {
            const duplicate = await request(app)
              .post('/api/v1/orders')
              .send({ ...body, items: [...body.items, ...body.items] });
            expect(duplicate.status).toBe(409);
            const results = await Promise.all([
              request(app).post('/api/v1/orders').send(body),
              request(app).post('/api/v1/orders').send(body),
            ]);
            expect(results.map((r) => r.status).sort()).toEqual([201, 409]);
            expect(
              (await prisma.productVariant.findUniqueOrThrow({ where: { id: variantId } }))
                .stockQuantity,
            ).toBe(0);
          } else {
            const created = await request(app).post('/api/v1/orders').send(body);
            expect(created.status).toBe(201);
            await prisma.order.update({
              where: { orderCode: created.body.data.orderCode },
              data: { expiresAt: new Date(Date.now() - 121000) },
            });
            await Promise.all([releaseExpiredOrders(), releaseExpiredOrders()]);
            expect(
              (
                await prisma.order.findUniqueOrThrow({
                  where: { orderCode: created.body.data.orderCode },
                })
              ).status,
            ).toBe('CANCELLED_EXPIRED');
            expect(
              (await prisma.productVariant.findUniqueOrThrow({ where: { id: variantId } }))
                .stockQuantity,
            ).toBe(1);
            await releaseExpiredOrders();
            expect(
              (await prisma.productVariant.findUniqueOrThrow({ where: { id: variantId } }))
                .stockQuantity,
            ).toBe(1);
          }
        } finally {
          await prisma.order.deleteMany({ where: { customerEmail: email } });
          await prisma.product.delete({ where: { id: product.id } });
        }
      },
    );
  it('TC-08: switches combo to ORDER when a component is missing and hides separate-purchase suggestions', async () => {
    const suffix = randomUUID();
    const category = await prisma.category.upsert({
      where: { code: 'TAROT' },
      update: {},
      create: { code: 'TAROT', slug: 'tarot' },
    });
    const product = await prisma.product.create({
      data: {
        categoryId: category.id,
        slug: `combo-product-${suffix}`,
        titleVi: 'Bài combo',
        titleEn: 'Combo deck',
        isPublished: true,
        variants: {
          create: [
            {
              sku: `combo-a-${suffix}`,
              slug: 'a',
              nameVi: 'A',
              price: 500000,
              stockQuantity: 5,
              allowOrder: true,
              etaText: '10 ngày',
            },
            {
              sku: `combo-b-${suffix}`,
              slug: 'b',
              nameVi: 'B',
              price: 500000,
              stockQuantity: 0,
              allowOrder: true,
              etaText: '14 ngày',
            },
          ],
        },
      },
      include: { variants: { orderBy: { slug: 'asc' } } },
    });
    const admin = await prisma.user.create({
      data: { email: `combo-${suffix}@example.com`, fullName: 'Admin', role: 'ADMIN' },
    });
    const token = jwt.sign({ tokenVersion: 0 }, env.JWT_ACCESS_SECRET, { subject: admin.id });
    const app = createApp();
    let comboId: string | undefined;
    try {
      const created = await request(app)
        .post('/api/v1/admin/combos')
        .set('Authorization', `Bearer ${token}`)
        .send({
          slug: `combo-${suffix}`,
          titleVi: 'Combo thử',
          comboPrice: 1200000,
          isPublished: true,
          items: [
            { variantId: product.variants[0]!.id, quantity: 1 },
            { variantId: product.variants[1]!.id, quantity: 2 },
          ],
        });
      expect(created.status).toBe(201);
      comboId = created.body.data.id;
      let detail = await request(app).get(`/api/v1/combos/combo-${suffix}`);
      expect(detail.body.data.effectiveStockMode).toBe('ORDER');
      expect(detail.body.data.showBuySeparately).toBe(false);
      await prisma.productVariant.update({
        where: { id: product.variants[1]!.id },
        data: { stockQuantity: 3 },
      });
      detail = await request(app).get(`/api/v1/combos/combo-${suffix}`);
      expect(detail.body.data.effectiveStockMode).toBe('IN_STOCK');
      expect(detail.body.data.effectiveStock).toBe(1);
      expect(detail.body.data.showBuySeparately).toBe(true);
      expect(
        (
          await request(app)
            .delete(`/api/v1/admin/combos/${comboId}`)
            .set('Authorization', `Bearer ${token}`)
        ).status,
      ).toBe(200);
    } finally {
      if (comboId) await prisma.combo.deleteMany({ where: { id: comboId } });
      await prisma.product.deleteMany({ where: { id: product.id } });
      await cleanupAuditLogs({ actorId: admin.id });
      await prisma.user.deleteMany({ where: { id: admin.id } });
    }
  });
});
