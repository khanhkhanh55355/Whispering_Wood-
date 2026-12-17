import { describe, expect, it } from 'vitest';
import {
  applyPointsRedemption,
  evaluatePromotions,
  groupBasketEntries,
  voucherUsageIdentity,
  type PromotionContext,
} from '../src/services/pricing.service';
import type { User } from '@prisma/client';

describe('pricing steps', () => {
  it('groups duplicate basket identities while retaining the last price snapshot', () => {
    expect(
      groupBasketEntries([
        { variantId: 'variant', quantity: 1, previousUnitPrice: 10 },
        { comboId: 'variant', quantity: 3 },
        { variantId: 'variant', quantity: 2, previousUnitPrice: 11 },
      ]),
    ).toEqual([
      { variantId: 'variant', quantity: 3, previousUnitPrice: 11 },
      { comboId: 'variant', quantity: 3 },
    ]);
  });
  it('evaluates registered strategies in order, retains the first tie and propagates validation failures', async () => {
    const ctx = {} as PromotionContext;
    const calls: number[] = [];
    const best = await evaluatePromotions(ctx, [
      async () => {
        calls.push(1);
        return [{ amount: 5, source: 'FIRST' }];
      },
      () => {
        calls.push(2);
        return [{ amount: 5, source: 'SECOND' }];
      },
    ]);
    expect(calls).toEqual([1, 2]);
    expect(best?.source).toBe('FIRST');
    await expect(
      evaluatePromotions(ctx, [
        () => {
          throw new Error('invalid voucher');
        },
      ]),
    ).rejects.toThrow('invalid voucher');
  });
  it('limits redeemed points to both remaining eligible goods and remaining Admin budget', () => {
    const ctx = {
      user: { availablePoints: 1000 } as User,
      input: {
        items: [],
        shippingMethod: 'SPX_STANDARD' as const,
        redeemPoints: 100,
        locale: 'vi' as const,
      },
      perBenefitCap: 50,
      eligibleSubtotal: 80,
      cap: 60,
    };
    expect(applyPointsRedemption(ctx, 40)).toBe(20);
    expect(applyPointsRedemption({ ...ctx, cap: 200 }, 40)).toBe(40);
    expect(() => applyPointsRedemption({ ...ctx, user: null }, 40)).toThrow();
  });
  it('combines userId with normalized email and phone across member and guest orders', () => {
    expect(voucherUsageIdentity(null)).toBeNull();
    expect(
      voucherUsageIdentity(
        { id: 'u1', email: ' User@Example.com ', phone: ' 0908111222 ' },
        { customerEmail: 'user@example.com', customerPhone: '0908333444' },
      ),
    ).toEqual({
      OR: [
        { userId: 'u1' },
        {
          OR: [
            { canonicalEmail: 'user@example.com' },
            {
              canonicalEmail: null,
              customerEmail: { equals: 'user@example.com', mode: 'insensitive' },
            },
          ],
        },
        { customerPhone: '0908111222' },
        { customerPhone: '0908333444' },
      ],
    });
    expect(
      voucherUsageIdentity(null, {
        customerEmail: 'Guest@Example.com',
        customerPhone: '0908555666',
      }),
    ).toEqual({
      OR: [
        {
          OR: [
            { canonicalEmail: 'guest@example.com' },
            {
              canonicalEmail: null,
              customerEmail: { equals: 'guest@example.com', mode: 'insensitive' },
            },
          ],
        },
        { customerPhone: '0908555666' },
      ],
    });
  });
});
