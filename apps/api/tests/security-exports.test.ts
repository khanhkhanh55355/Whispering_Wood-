import { expect, it } from 'vitest';
import { prisma } from '../src/lib/prisma';
import { exportOrdersCsv } from '../src/services/staff.service';
import { randomUUID } from 'node:crypto';
it('escapes leading whitespace before formula operators in order exports', async () => {
  const order = await prisma.order.create({
    data: {
      orderCode: `WW${randomUUID()}`,
      customerName: '  =1+1',
      customerPhone: '0901234567',
      province: 'HCM',
      district: '1',
      ward: '1',
      street: '1',
      shippingMethod: 'SPX_STANDARD',
      subtotal: 1000,
      finalAmount: 1000,
      expiresAt: new Date(),
    },
  });
  try {
    expect(String(await exportOrdersCsv({ q: order.orderCode }))).toContain('"\'  =1+1"');
  } finally {
    await prisma.order.delete({ where: { id: order.id } });
  }
});
