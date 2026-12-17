import type { User } from '@prisma/client';
import { prisma } from '../lib/prisma';
import { AppError } from '../lib/errors';
import type { BasketInput } from '../validators/orders.schema';
import { quoteOrder } from './pricing.service';
import { lockedUser } from './orders.service';

export const readCart = async (userId: string) => ({
  items: await prisma.cartItem.findMany({
    where: { userId },
    orderBy: [{ updatedAt: 'asc' }, { id: 'asc' }],
  }),
});

export async function writeCart(user: User, items: BasketInput['items']) {
  return prisma.$transaction(async (tx) => {
    await lockedUser(tx, user);
    if (items.length) {
      const settings = await tx.storeSetting.upsert({
        where: { id: 'default' },
        create: {},
        update: {},
      });
      await quoteOrder(
        tx,
        { items, shippingMethod: 'SPX_STANDARD', redeemPoints: 0, locale: user.preferredLocale },
        user,
        settings,
      );
    }
    const grouped = new Map<string, { variantId?: string; comboId?: string; quantity: number }>();
    for (const item of items) {
      const key = item.variantId ?? item.comboId!;
      grouped.set(key, {
        variantId: item.variantId,
        comboId: item.comboId,
        quantity: (grouped.get(key)?.quantity ?? 0) + item.quantity,
      });
    }
    await tx.cartItem.deleteMany({ where: { userId: user.id } });
    if (grouped.size)
      await tx.cartItem.createMany({
        data: [...grouped.values()].map((item) => ({ ...item, userId: user.id })),
      });
    return {
      items: await tx.cartItem.findMany({ where: { userId: user.id }, orderBy: { id: 'asc' } }),
    };
  });
}

export async function patchCart(user: User, id: string, quantity: number) {
  if (!Number.isSafeInteger(quantity) || quantity <= 0 || quantity > 2147483647)
    throw new AppError(400, 'VALIDATION_ERROR', 'Số lượng không hợp lệ.');
  return prisma.$transaction(async (tx) => {
    await lockedUser(tx, user);
    const updated = await tx.cartItem.updateMany({
      where: { id, userId: user.id },
      data: { quantity },
    });
    if (!updated.count)
      throw new AppError(404, 'CART_ITEM_NOT_FOUND', 'Không tìm thấy mục giỏ hàng.');
    const items = await tx.cartItem.findMany({
      where: { userId: user.id },
      orderBy: { id: 'asc' },
    });
    const settings = await tx.storeSetting.upsert({
      where: { id: 'default' },
      create: {},
      update: {},
    });
    await quoteOrder(
      tx,
      {
        items: items.map((i) => ({
          ...(i.variantId ? { variantId: i.variantId } : { comboId: i.comboId! }),
          quantity: i.quantity,
        })),
        shippingMethod: 'SPX_STANDARD',
        redeemPoints: 0,
        locale: user.preferredLocale,
      },
      user,
      settings,
    );
    return { items };
  });
}

export async function deleteCart(user: User, id?: string) {
  return prisma.$transaction(async (tx) => {
    await lockedUser(tx, user);
    const deleted = await tx.cartItem.deleteMany({
      where: { userId: user.id, ...(id ? { id } : {}) },
    });
    if (id && !deleted.count)
      throw new AppError(404, 'CART_ITEM_NOT_FOUND', 'Không tìm thấy mục giỏ hàng.');
    return { items: await tx.cartItem.findMany({ where: { userId: user.id } }) };
  });
}
