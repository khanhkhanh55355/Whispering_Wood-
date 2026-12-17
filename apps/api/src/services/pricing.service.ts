import { lockInventoryProducts } from './catalog.service';
import {
  Prisma,
  type OrderItem,
  type ProductVariant,
  type StoreSetting,
  type User,
} from '@prisma/client';
import { AppError } from '../lib/errors';
import { money, multiplyMoney, percentMoney, sumMoney } from '../lib/money';
import { birthdayOfferSchema, birthdayShopOfferSchema } from '../validators/admin.schema';
import type { BasketInput } from '../validators/orders.schema';
import { comboAvailability, comboInclude, stockMode, variantPrice } from './catalog.service';
import { canonicalEmail } from '../lib/canonical';

export async function countDeckQuantity(
  tx: Prisma.TransactionClient,
  items: { variantId: string; quantity: number }[],
) {
  const variants = await tx.productVariant.findMany({
    where: { id: { in: [...new Set(items.map((i) => i.variantId))] } },
    select: { id: true, product: { select: { category: { select: { code: true } } } } },
  });
  const decks = new Set(
    variants
      .filter((v) => ['TAROT', 'ORACLE', 'LENORMAND'].includes(v.product.category.code))
      .map((v) => v.id),
  );
  return items.reduce((sum, item) => sum + (decks.has(item.variantId) ? item.quantity : 0), 0);
}
const usedPromotionWhere: Prisma.OrderWhereInput = {
  status: { notIn: ['CANCELLED_BY_USER', 'CANCELLED_EXPIRED'] },
  NOT: { status: 'CANCELLED_BY_ADMIN', paymentStatus: { in: ['UNPAID', 'RECONCILING'] } },
};
function vnYear(now: Date) {
  return new Date(now.getTime() + 7 * 3600_000).getUTCFullYear();
}
function calendarYearVN(now: Date) {
  const year = vnYear(now);
  return {
    gte: new Date(Date.UTC(year, 0, 1) - 7 * 3600_000),
    lt: new Date(Date.UTC(year + 1, 0, 1) - 7 * 3600_000),
  };
}

export type PricedLine = Pick<
  OrderItem,
  | 'variantId'
  | 'comboId'
  | 'productTitle'
  | 'variantName'
  | 'unitPrice'
  | 'quantity'
  | 'isSaleItem'
  | 'stockModeAtBuy'
> & { productId: string; categoryId: string; etaText: string | null; etaDate: Date | null };
type Variant = ProductVariant & {
  product: { id: string; categoryId: string; titleVi: string; isPublished: boolean };
};
export interface Quote {
  items: PricedLine[];
  subtotal: number;
  discountAmount: number;
  discountSource: string | null;
  voucherId: string | null;
  pointsUsed: number;
  finalAmount: number;
  isFreeShipApplied: boolean;
  hasOrderItem: boolean;
  expectedEtaText: string | null;
  expectedEtaDate: Date | null;
  warnings: string[];
}

function birthdayWindow(month: number, day: number, before: number, after: number, now: Date) {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Ho_Chi_Minh',
    year: 'numeric',
    month: 'numeric',
    day: 'numeric',
  }).formatToParts(now);
  const value = (type: string) => Number(parts.find((p) => p.type === type)!.value);
  const year = value('year');
  const today = Date.UTC(year, value('month') - 1, value('day'));
  return [year - 1, year, year + 1].some((y) => {
    const anchor = new Date(Date.UTC(y, month - 1, day));
    return (
      anchor.getUTCMonth() === month - 1 &&
      anchor.getUTCDate() === day &&
      today >= anchor.getTime() - before * 86400000 &&
      today <= anchor.getTime() + after * 86400000
    );
  });
}

export function groupBasketEntries(items: BasketInput['items']) {
  const grouped = new Map<
    string,
    { variantId?: string; comboId?: string; quantity: number; previousUnitPrice?: number }
  >();
  for (const item of items) {
    const key = item.variantId ? `variant:${item.variantId}` : `combo:${item.comboId}`;
    const existing = grouped.get(key);
    grouped.set(key, { ...item, quantity: (existing?.quantity ?? 0) + item.quantity });
  }
  return [...grouped.values()];
}

export async function priceAndValidateItems(
  tx: Prisma.TransactionClient,
  entries: ReturnType<typeof groupBasketEntries>,
  lock: boolean,
) {
  const comboIds = entries.flatMap((i) => (i.comboId ? [i.comboId] : [])).sort();
  if (lock && comboIds.length)
    await tx.$queryRaw(
      Prisma.sql`SELECT id FROM "Combo" WHERE id IN (${Prisma.join(comboIds.map((id) => Prisma.sql`${id}::uuid`))}) ORDER BY id FOR UPDATE`,
    );
  const combos = await tx.combo.findMany({
    where: { id: { in: comboIds }, isPublished: true },
    include: comboInclude,
  });
  if (combos.length !== comboIds.length)
    throw new AppError(404, 'PRODUCT_NOT_FOUND', 'Combo không còn bán.');
  const ids = [
    ...new Set([
      ...entries.flatMap((i) => (i.variantId ? [i.variantId] : [])),
      ...combos.flatMap((c) => c.items.map((i) => i.variantId)),
    ]),
  ].sort();
  if (lock) await lockInventoryProducts(tx, ids);
  if (lock && ids.length)
    await tx.$queryRaw(
      Prisma.sql`SELECT id FROM "ProductVariant" WHERE id IN (${Prisma.join(ids.map((id) => Prisma.sql`${id}::uuid`))}) ORDER BY id FOR UPDATE`,
    );
  const variants = await tx.productVariant.findMany({
    where: { id: { in: ids } },
    include: {
      product: { select: { id: true, categoryId: true, titleVi: true, isPublished: true } },
    },
  });
  const variantMap = new Map(variants.map((v) => [v.id, v]));
  const items: PricedLine[] = [];
  const warnings: string[] = [];
  const now = new Date();
  let hasOrderItem = false;
  let totalQuantity = 0;
  const add = (
    variant: Variant | undefined,
    quantity: number,
    amount: number,
    comboId: string | null,
    forcedMode?: 'ORDER' | 'PRE_ORDER',
    fallbackEta?: string,
    fallbackDate?: Date | null,
  ) => {
    if (!Number.isSafeInteger(quantity) || quantity < 1 || quantity > 2147483647)
      throw new AppError(400, 'VALIDATION_ERROR', 'Số lượng vượt giới hạn.');
    if (!variant || !variant.isActive || !variant.product.isPublished)
      throw new AppError(409, 'INSUFFICIENT_STOCK', 'Sản phẩm không còn bán.');
    const mode = forcedMode ?? stockMode(variant);
    if (mode === 'OUT_OF_STOCK')
      throw new AppError(409, 'INSUFFICIENT_STOCK', 'Sản phẩm đã hết hàng.');
    if (mode !== 'IN_STOCK') {
      hasOrderItem = true;
      if (!variant.etaText && !fallbackEta)
        throw new AppError(409, 'PRODUCT_ETA_REQUIRED', 'Sản phẩm đặt hàng chưa có ETA.');
    }
    totalQuantity += quantity;
    const unitPrice = Math.floor(amount / quantity);
    const remainder = amount % quantity;
    const base = {
      variantId: variant.id,
      comboId,
      productId: variant.productId,
      categoryId: variant.product.categoryId,
      productTitle: variant.product.titleVi,
      variantName: variant.nameVi,
      isSaleItem: variantPrice(variant, now).isOnSale,
      stockModeAtBuy: mode,
      etaText: variant.etaText ?? fallbackEta ?? null,
      etaDate: variant.etaDate ?? fallbackDate ?? null,
    };
    if (quantity > remainder) items.push({ ...base, unitPrice, quantity: quantity - remainder });
    if (remainder) items.push({ ...base, unitPrice: unitPrice + 1, quantity: remainder });
  };
  for (const entry of entries) {
    if (entry.variantId) {
      const variant = variantMap.get(entry.variantId);
      if (!variant) throw new AppError(404, 'PRODUCT_NOT_FOUND', 'Không tìm thấy biến thể.');
      const price = variantPrice(variant, now).effectivePrice;
      add(variant, entry.quantity, multiplyMoney(price, entry.quantity), null);
      if (entry.previousUnitPrice !== undefined && entry.previousUnitPrice !== price)
        warnings.push('PRICE_CHANGED');
    } else {
      const combo = combos.find((c) => c.id === entry.comboId)!;
      const components = combo.items.map((i) => ({ ...i, variant: variantMap.get(i.variantId)! }));
      const availability = comboAvailability(
        components.map((i) => ({ ...i, quantity: i.quantity * entry.quantity })),
      );
      if (availability.effectiveStockMode === 'OUT_OF_STOCK')
        throw new AppError(409, 'INSUFFICIENT_STOCK', 'Combo không còn đủ thành phần.');
      if (availability.effectiveStockMode !== 'IN_STOCK') hasOrderItem = true;
      const comboEta = [
        ...new Set(components.flatMap((i) => (i.variant.etaText ? [i.variant.etaText] : []))),
      ].join('; ');
      const comboDate = components
        .flatMap((i) => (i.variant.etaDate ? [i.variant.etaDate] : []))
        .sort((a, b) => b.getTime() - a.getTime())[0];
      const amount = multiplyMoney(combo.comboPrice, entry.quantity);
      const weights = components.map((i) => BigInt(i.variant.price) * BigInt(i.quantity));
      const totalWeight = weights.reduce((a, b) => a + b, 0n);
      let allocated = 0;
      components.forEach((component, index) => {
        const value =
          index === components.length - 1
            ? amount - allocated
            : Number((BigInt(amount) * weights[index]!) / totalWeight);
        allocated += value;
        const quantity = component.quantity * entry.quantity;
        const deferred =
          !component.variant.isPreOrder &&
          component.variant.allowOrder &&
          quantity > component.variant.stockQuantity
            ? ('ORDER' as const)
            : undefined;
        add(component.variant, quantity, value, combo.id, deferred, comboEta, comboDate);
      });
      if (entry.previousUnitPrice !== undefined && entry.previousUnitPrice !== combo.comboPrice)
        warnings.push('PRICE_CHANGED');
    }
  }
  const required = new Map<string, number>();
  const allDemand = new Map<string, number>();
  for (const item of items)
    allDemand.set(item.variantId, (allDemand.get(item.variantId) ?? 0) + item.quantity);
  if (lock) {
    if (totalQuantity > 20)
      throw new AppError(400, 'ORDER_QUANTITY_LIMIT', 'Mỗi đơn tối đa 20 sản phẩm.');
    const limited = await tx.productVariant.findMany({
      where: {
        id: { in: [...allDemand.keys()] },
        OR: [
          { isLimited: true },
          { product: { isCollectorHighlight: true } },
          { product: { collectorBadge: { not: null } } },
        ],
      },
      select: { id: true },
    });
    const limitedIds = new Set(limited.map((v) => v.id));
    for (const [id, quantity] of allDemand)
      if (quantity > (limitedIds.has(id) ? 2 : 5))
        throw new AppError(
          400,
          'ORDER_QUANTITY_LIMIT',
          limitedIds.has(id)
            ? 'Sản phẩm giới hạn chỉ được đặt tối đa 2 bộ mỗi đơn.'
            : 'Mỗi sản phẩm chỉ được đặt tối đa 5 bộ mỗi đơn.',
        );
  }
  for (const [id, quantity] of allDemand) {
    const variant = variantMap.get(id)!;
    if (!variant.isPreOrder && !variant.allowOrder && quantity > variant.stockQuantity)
      throw new AppError(
        409,
        'INSUFFICIENT_STOCK',
        'Thành phần không cho đặt thêm đã vượt tồn kho.',
      );
  }
  for (const item of items.filter((i) => i.stockModeAtBuy === 'IN_STOCK'))
    required.set(item.variantId, (required.get(item.variantId) ?? 0) + item.quantity);
  for (const [id, quantity] of required)
    if (variantMap.get(id)!.stockQuantity < quantity)
      throw new AppError(409, 'INSUFFICIENT_STOCK', 'Tổng số lượng vượt tồn kho.');
  return { items, warnings, now, hasOrderItem, totalQuantity };
}

export interface Promotion {
  amount: number;
  source: string;
  voucherId?: string;
}
type Offer = { discountType: string; discountValue: number; maxDiscount?: number | null };
export interface PromotionContext {
  tx: Prisma.TransactionClient;
  codes: string[];
  lock: boolean;
  eligibleItems: PricedLine[];
  eligibleSubtotal: number;
  cap: number;
  perBenefitCap: number;
  now: Date;
  user: User | null;
  settings: StoreSetting;
  contact?: { customerEmail?: string; customerPhone?: string };
  discounted: (base: number, offer: Offer) => number;
}
export type PromotionStrategy = (ctx: PromotionContext) => Promise<Promotion[]> | Promotion[];
export function voucherUsageIdentity(
  user: Pick<User, 'id' | 'email' | 'phone'> | null,
  contact?: { customerEmail?: string; customerPhone?: string },
): Prisma.OrderWhereInput | null {
  const emails = [
    ...new Set(
      [user?.email, contact?.customerEmail]
        .map((value) => (value ? canonicalEmail(value) : undefined))
        .filter((value): value is string => Boolean(value)),
    ),
  ];
  const phones = [
    ...new Set(
      [user?.phone, contact?.customerPhone]
        .map((value) => value?.trim())
        .filter((value): value is string => Boolean(value)),
    ),
  ];
  const clauses: Prisma.OrderWhereInput[] = [
    ...(user ? [{ userId: user.id }] : []),
    ...emails.map((email) => ({
      OR: [
        { canonicalEmail: email },
        { canonicalEmail: null, customerEmail: { equals: email, mode: 'insensitive' as const } },
      ],
    })),
    ...phones.map((phone) => ({ customerPhone: phone })),
  ];
  return clauses.length ? { OR: clauses } : null;
}
export const voucherPromotionStrategy: PromotionStrategy = async (ctx) => {
  const { tx, codes, lock, eligibleItems, now, user, contact, discounted } = ctx;
  const candidates: Promotion[] = [];
  if (lock && codes.length)
    await tx.$queryRaw(
      Prisma.sql`SELECT id FROM "Voucher" WHERE LOWER(code) IN (${Prisma.join(codes.map((c) => c.toLowerCase()))}) ORDER BY id FOR UPDATE`,
    );
  const vouchers = codes.length
    ? await tx.voucher.findMany({
        where: { OR: codes.map((code) => ({ code: { equals: code, mode: 'insensitive' } })) },
      })
    : [];
  for (const code of codes) {
    const voucher = vouchers.find((v) => v.code.toLowerCase() === code.toLowerCase());
    if (
      !voucher ||
      !voucher.isActive ||
      voucher.startAt > now ||
      voucher.endAt <= now ||
      (voucher.usageLimit !== null && voucher.usedCount >= voucher.usageLimit)
    )
      throw new AppError(400, 'VOUCHER_INVALID_OR_EXPIRED', 'Voucher không còn hiệu lực.');
    const targets = Array.isArray(voucher.scopeTargetIds) ? voucher.scopeTargetIds : [];
    const base = sumMoney(
      eligibleItems
        .filter(
          (i) =>
            voucher.scope === 'ALL' ||
            targets.includes(voucher.scope === 'PRODUCT' ? i.productId : i.categoryId),
        )
        .map((i) => multiplyMoney(i.unitPrice, i.quantity)),
    );
    if (!base || base < voucher.minOrderValue)
      throw new AppError(
        400,
        'VOUCHER_INVALID_OR_EXPIRED',
        'Đơn không đạt phạm vi hoặc giá trị tối thiểu.',
      );
    const identity = voucherUsageIdentity(user, contact);
    if (identity) {
      const used = await tx.order.count({
        where: {
          ...identity,
          voucherId: voucher.id,
          AND: [usedPromotionWhere, { NOT: { checkoutWarnings: { has: 'VOUCHER_RESTORED' } } }],
        },
      });
      if (used >= voucher.perUserLimit)
        throw new AppError(
          400,
          'VOUCHER_INVALID_OR_EXPIRED',
          'Voucher đã hết lượt cho khách hàng.',
        );
    }
    candidates.push({
      amount: discounted(base, voucher),
      source: 'VOUCHER',
      voucherId: voucher.id,
    });
  }
  return candidates;
};
function birthdayPromotion(
  ctx: PromotionContext,
  raw: unknown,
  month: number,
  day: number,
  source: string,
) {
  const { eligibleSubtotal, now, discounted } = ctx;
  const candidates: Promotion[] = [];
  const birthday = (raw: unknown, month: number, day: number, source: string) => {
    const parsed = (
      source === 'BIRTHDAY_SHOP' ? birthdayShopOfferSchema : birthdayOfferSchema
    ).safeParse(raw);
    if (
      parsed.success &&
      eligibleSubtotal >= parsed.data.minOrderValue &&
      birthdayWindow(month, day, parsed.data.daysBefore, parsed.data.daysAfter, now)
    )
      candidates.push({ amount: discounted(eligibleSubtotal, parsed.data), source });
  };
  birthday(raw, month, day, source);
  return candidates;
}
export const userBirthdayPromotionStrategy: PromotionStrategy = async (ctx) => {
  const { cap, user, settings } = ctx;
  if (
    user &&
    (await ctx.tx.order.count({
      where: {
        userId: user.id,
        discountSource: { in: ['BIRTHDAY_USER', 'BIRTHDAY_USER_POINTS'] },
        createdAt: calendarYearVN(ctx.now),
        AND: [usedPromotionWhere],
      },
    }))
  )
    return [];
  return cap && user?.birthday
    ? birthdayPromotion(
        ctx,
        settings.birthdayUserOffer,
        user.birthday.getUTCMonth() + 1,
        user.birthday.getUTCDate(),
        'BIRTHDAY_USER',
      )
    : [];
};
export const shopBirthdayPromotionStrategy: PromotionStrategy = async (ctx) => {
  const { cap, settings } = ctx;
  const offer = birthdayShopOfferSchema.safeParse(settings.birthdayShopOffer);
  const identity = voucherUsageIdentity(ctx.user, ctx.contact);
  if (offer.success && identity) {
    const today = new Date(ctx.now.getTime() + 7 * 3600_000);
    const day = Date.UTC(today.getUTCFullYear(), today.getUTCMonth(), today.getUTCDate());
    const anchors = [vnYear(ctx.now) - 1, vnYear(ctx.now), vnYear(ctx.now) + 1]
      .map((y) => Date.UTC(y, settings.shopBirthdayMonth - 1, settings.shopBirthdayDay))
      .filter(
        (anchor) =>
          day >= anchor - offer.data.daysBefore * 86400_000 &&
          day <= anchor + offer.data.daysAfter * 86400_000,
      )
      .sort((a, b) => Math.abs(a - day) - Math.abs(b - day));
    const anchor = anchors[0];
    if (
      anchor !== undefined &&
      (await ctx.tx.order.count({
        where: {
          ...identity,
          AND: [usedPromotionWhere],
          discountSource: { in: ['BIRTHDAY_SHOP', 'BIRTHDAY_SHOP_POINTS'] },
          createdAt: {
            gte: new Date(anchor - offer.data.daysBefore * 86400_000 - 7 * 3600_000),
            lt: new Date(anchor + (offer.data.daysAfter + 1) * 86400_000 - 7 * 3600_000),
          },
        },
      })) >= offer.data.perUserLimit
    )
      return [];
  }
  return cap
    ? birthdayPromotion(
        ctx,
        settings.birthdayShopOffer,
        settings.shopBirthdayMonth,
        settings.shopBirthdayDay,
        'BIRTHDAY_SHOP',
      )
    : [];
};
export const promotionStrategies: PromotionStrategy[] = [
  voucherPromotionStrategy,
  userBirthdayPromotionStrategy,
  shopBirthdayPromotionStrategy,
];
export async function evaluatePromotions(
  ctx: PromotionContext,
  strategies: PromotionStrategy[] = promotionStrategies,
) {
  const candidates: Promotion[] = [];
  for (const strategy of strategies) candidates.push(...(await strategy(ctx)));
  return candidates.sort((a, b) => b.amount - a.amount)[0];
}
export function applyPointsRedemption(
  ctx: Pick<PromotionContext, 'user' | 'perBenefitCap' | 'eligibleSubtotal' | 'cap'> & {
    input: BasketInput;
  },
  promotionAmount: number,
) {
  const { input, user, perBenefitCap, eligibleSubtotal, cap } = ctx;
  let pointsUsed = 0;
  if (input.redeemPoints) {
    if (!user) throw new AppError(401, 'AUTH_INVALID_CREDENTIALS', 'Cần đăng nhập để đổi điểm.');
    if (input.redeemPoints > user.availablePoints)
      throw new AppError(400, 'INSUFFICIENT_POINTS', 'Điểm khả dụng không đủ.');
    pointsUsed = Math.min(
      input.redeemPoints,
      perBenefitCap,
      eligibleSubtotal - promotionAmount,
      cap - promotionAmount,
    );
  }
  return pointsUsed;
}

export async function quoteOrder(
  tx: Prisma.TransactionClient,
  input: BasketInput,
  user: User | null,
  settings: StoreSetting,
  lock = false,
  contact?: { customerEmail?: string; customerPhone?: string },
): Promise<Quote> {
  const entries = groupBasketEntries(input.items);
  const { items, warnings, now, hasOrderItem } = await priceAndValidateItems(tx, entries, lock);
  const subtotal = sumMoney(items.map((i) => multiplyMoney(i.unitPrice, i.quantity)));
  const eligibleItems = items.filter((i) => !i.isSaleItem);
  const eligibleSubtotal = sumMoney(
    eligibleItems.map((i) => multiplyMoney(i.unitPrice, i.quantity)),
  );
  const codes = [
    ...new Set([...(input.voucherCodes ?? []), ...(input.voucherCode ? [input.voucherCode] : [])]),
  ].sort();
  if ((codes.length || input.redeemPoints) && !eligibleSubtotal)
    throw new AppError(400, 'VOUCHER_EXCLUDED_SALE_ITEM', 'Hàng Sale off không được giảm thêm.');
  if ((codes.length || input.redeemPoints) && !settings.maxOrderDiscountPercent)
    throw new AppError(400, 'DISCOUNT_LIMIT_NOT_CONFIGURED', 'Ưu đãi chưa được bật.');
  const cap = percentMoney(eligibleSubtotal, settings.maxOrderDiscountPercent ?? 0);
  const perBenefitCap = percentMoney(eligibleSubtotal, 5);
  if (codes.length > 2)
    throw new AppError(400, 'VALIDATION_ERROR', 'Mỗi yêu cầu tối đa 2 mã ưu đãi.');
  const discounted = (
    base: number,
    offer: { discountType: string; discountValue: number; maxDiscount?: number | null },
  ) =>
    Math.min(
      base,
      offer.discountType === 'PERCENT'
        ? Math.min(percentMoney(base, offer.discountValue), offer.maxDiscount ?? 0)
        : offer.discountValue,
      cap,
      perBenefitCap,
    );
  const best = await evaluatePromotions({
    tx,
    codes,
    lock,
    eligibleItems,
    eligibleSubtotal,
    cap,
    perBenefitCap,
    now,
    user,
    settings,
    contact,
    discounted,
  });
  const promotionAmount = money(best?.amount ?? 0);
  const pointsUsed = applyPointsRedemption(
    { input, user, perBenefitCap, eligibleSubtotal, cap },
    promotionAmount,
  );
  const discountAmount = sumMoney([promotionAmount, pointsUsed]);
  const discountSource = promotionAmount
    ? pointsUsed
      ? `${best!.source}_POINTS`
      : best!.source
    : pointsUsed
      ? 'POINTS'
      : null;
  const etaItems = items.filter((i) => i.stockModeAtBuy !== 'IN_STOCK');
  const etaDates = etaItems
    .flatMap((i) => (i.etaDate ? [i.etaDate] : []))
    .sort((a, b) => b.getTime() - a.getTime());
  if (hasOrderItem) warnings.push('WAIT_FOR_ALL_ITEMS');
  if (hasOrderItem && !user) warnings.push('GUEST_ORDER_NOT_ALLOWED');
  return {
    items,
    subtotal,
    discountAmount,
    discountSource,
    voucherId: promotionAmount ? (best?.voucherId ?? null) : null,
    pointsUsed,
    finalAmount: money(subtotal - discountAmount),
    isFreeShipApplied:
      (await countDeckQuantity(tx, items)) >= 2 && input.shippingMethod === 'SPX_STANDARD',
    hasOrderItem,
    expectedEtaText: etaItems.length
      ? [...new Set(etaItems.map((i) => i.etaText).filter(Boolean))].join('; ')
      : null,
    expectedEtaDate: etaDates[0] ?? null,
    warnings: [...new Set(warnings)],
  };
}
