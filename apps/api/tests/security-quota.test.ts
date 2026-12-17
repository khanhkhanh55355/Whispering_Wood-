import { createHmac, randomUUID } from 'node:crypto';
import { it, expect } from 'vitest';
import { prisma } from '../src/lib/prisma';
import { env } from '../src/config/env';
import { createOrder } from '../src/services/orders.service';
import { checkoutSchema } from '../src/validators/orders.schema';
it.each(['ip', 'user', 'email', 'phone'] as const)(
  'enforces the independent five-order %s quota atomically and excludes expired orders',
  async (identity) => {
    const suffix = randomUUID();
    const name = `Quota-${suffix}`;
    const user = await prisma.user.create({
      data: { email: `${suffix}@example.com`, fullName: name },
    });
    const category = await prisma.category.upsert({
      where: { code: 'TAROT' },
      update: {},
      create: { code: 'TAROT', slug: 'tarot' },
    });
    const product = await prisma.product.create({
      data: {
        categoryId: category.id,
        slug: suffix,
        titleVi: name,
        titleEn: name,
        isPublished: true,
        variants: {
          create: { sku: suffix, slug: 'standard', nameVi: name, price: 10000, stockQuantity: 10 },
        },
      },
      include: { variants: true },
    });
    const input = checkoutSchema.parse({
      items: [{ variantId: product.variants[0]!.id, quantity: 1 }],
      customerName: name,
      customerEmail: `${suffix}@example.com`,
      customerPhone: '0912345678',
      province: 'HCM',
      district: '1',
      ward: '1',
      street: '1',
      acceptedPolicy: true,
    });
    const ip = `test-${suffix}`;
    try {
      for (let i = 0; i < 5; i++)
        await prisma.order.create({
          data: {
            orderCode: `${suffix}-${i}`,
            customerName: name,
            customerEmail:
              identity === 'email' ? input.customerEmail : `${i}-${suffix}@example.com`,
            customerPhone: identity === 'phone' ? input.customerPhone! : `090000000${i}`,
            userId: identity === 'user' ? user.id : undefined,
            clientIpHash:
              identity === 'ip'
                ? createHmac('sha256', env.JWT_ACCESS_SECRET).update(`ip:${ip}`).digest('hex')
                : null,
            province: 'HCM',
            district: '1',
            ward: '1',
            street: '1',
            shippingMethod: 'SPX_STANDARD',
            subtotal: 10000,
            finalAmount: 10000,
            expiresAt: new Date(Date.now() + 600000),
          },
        });
      await expect(
        createOrder(input, identity === 'user' ? user : undefined, { ip }),
      ).rejects.toMatchObject({ code: 'PENDING_ORDER_LIMIT' });
      expect(
        (await prisma.productVariant.findUniqueOrThrow({ where: { id: product.variants[0]!.id } }))
          .stockQuantity,
      ).toBe(10);
      await prisma.order.updateMany({
        where: { customerName: name },
        data: { expiresAt: new Date(0) },
      });
      expect(
        (await createOrder(input, identity === 'user' ? user : undefined, { ip })).finalAmount,
      ).toBe(10000);
    } finally {
      await prisma.order.deleteMany({ where: { customerName: name } });
      await prisma.inventoryLog.deleteMany({ where: { variantId: product.variants[0]!.id } });
      await prisma.product.delete({ where: { id: product.id } });
      await prisma.user.delete({ where: { id: user.id } });
    }
  },
);
