import { env } from '../src/config/env';
import request from 'supertest';
import { randomUUID } from 'node:crypto';
import { expect, it } from 'vitest';
import { prisma } from '../src/lib/prisma';
import { createApp } from '../src/app';
it('serializes duplicate checkout keys and enforces five open orders per contact', async () => {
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
      titleEn: 'Security',
      titleVi: 'Security',
      isPublished: true,
      variants: {
        create: {
          sku: suffix,
          slug: 'security',
          nameVi: 'Security',
          price: 10000,
          stockQuantity: 50,
        },
      },
    },
    include: { variants: true },
  });
  const email = `${suffix}@example.com`;
  const body = {
    customerName: 'Security fixture',
    customerEmail: email,
    customerPhone: '0987654321',
    province: 'HCM',
    district: '1',
    ward: '1',
    street: '1',
    acceptedPolicy: true,
    items: [{ variantId: product.variants[0]!.id, quantity: 1 }],
  };
  const app = createApp();
  const originalIpSource = env.CLIENT_IP_SOURCE;
  env.CLIENT_IP_SOURCE = 'railway';
  try {
    const key = randomUUID();
    const responses = await Promise.all(
      [1, 2].map((n) =>
        request(app)
          .post('/api/v1/orders')
          .set('Idempotency-Key', key)
          .set('X-Real-IP', `198.51.100.${n}`)
          .send(body),
      ),
    );
    expect(responses.map((r) => r.status)).toEqual([201, 201]);
    expect(responses[0]!.body.data.orderCode).toBe(responses[1]!.body.data.orderCode);
    expect(
      (await prisma.productVariant.findUniqueOrThrow({ where: { id: product.variants[0]!.id } }))
        .stockQuantity,
    ).toBe(49);
    const changed = await request(app)
      .post('/api/v1/orders')
      .set('Idempotency-Key', key)
      .send({ ...body, street: 'changed' });
    expect(changed.status).toBe(409);
    for (let i = 0; i < 4; i++)
      expect(
        (await request(app).post('/api/v1/orders').set('Idempotency-Key', randomUUID()).send(body))
          .status,
      ).toBe(201);
    const blocked = await request(app)
      .post('/api/v1/orders')
      .set('Idempotency-Key', randomUUID())
      .send(body);
    expect(blocked.status).toBe(429);
    expect(blocked.body.error.code).toBe('PENDING_ORDER_LIMIT');
  } finally {
    env.CLIENT_IP_SOURCE = originalIpSource;
    await prisma.order.deleteMany({ where: { customerEmail: email } });
    await prisma.inventoryLog.deleteMany({ where: { variantId: product.variants[0]!.id } });
    await prisma.product.delete({ where: { id: product.id } });
  }
}, 30000);
