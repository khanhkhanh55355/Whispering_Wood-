import type { OrderStatus, PaymentStatus } from '@prisma/client';
import { prisma } from '../lib/prisma';
import { AppError } from '../lib/errors';

export type PresetRange = '7d' | '30d' | '90d' | '12m';
export type AnalyticsRangeMode = PresetRange | 'year' | 'custom';
export interface AnalyticsQuery {
  range?: PresetRange;
  year?: number;
  from?: string;
  to?: string;
}
const DAY = 86400000;
const OFFSET = 7 * 3600000;
const categories = ['TAROT', 'ORACLE', 'LENORMAND', 'COMBO', 'OTHER'] as const;
const statuses = ['PENDING', 'PROCESSING', 'SHIPPING', 'COMPLETED', 'CANCELLED_REFUNDED'] as const;
type Status = (typeof statuses)[number];
function statusGroup(status: OrderStatus): Status {
  if (status.startsWith('CANCELLED') || status === 'REFUNDED') return 'CANCELLED_REFUNDED';
  if (status === 'PENDING_PAYMENT' || status === 'PENDING_RECONCILE') return 'PENDING';
  if (status === 'SHIPPING' || status === 'COMPLETED') return status;
  return 'PROCESSING';
}
function integer(value: bigint): number {
  const result = Number(value);
  if (!Number.isSafeInteger(result))
    throw new AppError(500, 'ANALYTICS_OVERFLOW', 'Tổng thống kê vượt giới hạn số nguyên an toàn.');
  return result;
}
const sum = (values: number[]) =>
  integer(values.reduce((total, value) => total + BigInt(value), 0n));
const bucket = (date: Date, monthly: boolean) =>
  new Date(date.getTime() + OFFSET).toISOString().slice(0, monthly ? 7 : 10);

function parseYmd(value: string) {
  const [y, m, d] = value.split('-').map(Number);
  return { y: y!, m: m!, d: d! };
}

export function analyticsPeriod(input: PresetRange | AnalyticsQuery = '30d', now = new Date()) {
  const query: AnalyticsQuery = typeof input === 'string' ? { range: input } : input;
  if (query.year !== undefined) {
    const year = query.year;
    const start = Date.UTC(year, 0, 1) - OFFSET;
    const end = Date.UTC(year + 1, 0, 1) - OFFSET;
    const previousStart = Date.UTC(year - 1, 0, 1) - OFFSET;
    const buckets = Array.from(
      { length: 12 },
      (_, i) => `${year}-${String(i + 1).padStart(2, '0')}`,
    );
    return {
      range: 'year' as AnalyticsRangeMode,
      year,
      start: new Date(start),
      end: new Date(end),
      previousStart: new Date(previousStart),
      buckets,
      monthly: true,
    };
  }
  if (query.from && query.to) {
    const f = parseYmd(query.from);
    const t = parseYmd(query.to);
    const start = Date.UTC(f.y, f.m - 1, f.d) - OFFSET;
    const end = Date.UTC(t.y, t.m - 1, t.d + 1) - OFFSET;
    const days = Math.round((end - start) / DAY);
    const previousStart = start - days * DAY;
    const monthly = days > 90;
    const buckets: string[] = [];
    if (monthly) {
      let y = f.y,
        m = f.m;
      while (y < t.y || (y === t.y && m <= t.m)) {
        buckets.push(`${y}-${String(m).padStart(2, '0')}`);
        m += 1;
        if (m > 12) {
          m = 1;
          y += 1;
        }
      }
    } else {
      for (let i = 0; i < days; i++) buckets.push(bucket(new Date(start + i * DAY), false));
    }
    return {
      range: 'custom' as AnalyticsRangeMode,
      from: query.from,
      to: query.to,
      start: new Date(start),
      end: new Date(end),
      previousStart: new Date(previousStart),
      buckets,
      monthly,
    };
  }
  const range: PresetRange = query.range ?? '30d';
  const local = new Date(now.getTime() + OFFSET);
  const monthly = range === '12m';
  const count = monthly ? 12 : Number(range.slice(0, -1));
  const end = monthly
    ? Date.UTC(local.getUTCFullYear(), local.getUTCMonth() + 1, 1) - OFFSET
    : Date.UTC(local.getUTCFullYear(), local.getUTCMonth(), local.getUTCDate() + 1) - OFFSET;
  const start = monthly
    ? Date.UTC(local.getUTCFullYear(), local.getUTCMonth() - 11, 1) - OFFSET
    : end - count * DAY;
  const previousStart = monthly
    ? Date.UTC(local.getUTCFullYear(), local.getUTCMonth() - 23, 1) - OFFSET
    : start - count * DAY;
  const buckets = Array.from({ length: count }, (_, i) =>
    monthly
      ? bucket(
          new Date(Date.UTC(local.getUTCFullYear(), local.getUTCMonth() - 11 + i, 1) - OFFSET),
          true,
        )
      : bucket(new Date(start + i * DAY), false),
  );
  return {
    range: range as AnalyticsRangeMode,
    start: new Date(start),
    end: new Date(end),
    previousStart: new Date(previousStart),
    buckets,
    monthly,
  };
}

export async function analytics(input: PresetRange | AnalyticsQuery = '30d') {
  const now = new Date();
  const period = analyticsPeriod(input, now);
  // One repeatable snapshot keeps payment/refund totals consistent across every chart.
  return prisma.$transaction(
    async (tx) => {
      const [bounds, rows, priorCustomers] = await Promise.all([
        tx.order.aggregate({ _min: { createdAt: true }, _max: { createdAt: true } }),
        tx.order.findMany({
          where: { createdAt: { gte: period.previousStart, lt: period.end } },
          select: {
            id: true,
            createdAt: true,
            finalAmount: true,
            status: true,
            paymentStatus: true,
            paidAt: true,
            userId: true,
            customerPhone: true,
            customerEmail: true,
            isFreeShipApplied: true,
            discountAmount: true,
            pointsUsed: true,
            voucherId: true,
            voucher: { select: { id: true, code: true } },
            payments: { select: { amount: true } },
            refunds: { select: { amount: true } },
            items: {
              orderBy: { id: 'asc' },
              select: {
                id: true,
                comboId: true,
                unitPrice: true,
                quantity: true,
                variant: {
                  select: {
                    product: {
                      select: {
                        id: true,
                        titleVi: true,
                        titleEn: true,
                        category: { select: { code: true } },
                      },
                    },
                  },
                },
              },
            },
          },
        }),
        tx.order.findMany({
          where: {
            createdAt: { lt: period.start },
            status: { notIn: ['CANCELLED_EXPIRED', 'CANCELLED_BY_USER', 'CANCELLED_BY_ADMIN'] },
          },
          select: { userId: true, customerPhone: true, customerEmail: true },
        }),
      ]);
      const currentYear = new Date(now.getTime() + OFFSET).getUTCFullYear();
      const minYear = bounds._min.createdAt
        ? Math.min(currentYear, new Date(bounds._min.createdAt.getTime() + OFFSET).getUTCFullYear())
        : currentYear;
      const maxYear = bounds._max.createdAt
        ? Math.max(currentYear, new Date(bounds._max.createdAt.getTime() + OFFSET).getUTCFullYear())
        : currentYear;
      const availableYears: number[] = [];
      for (let y = maxYear; y >= minYear; y--) availableYears.push(y);
      const orders = rows.map((order) => {
        const netBankCash = sum([
          ...order.payments.map((row) => row.amount),
          ...order.refunds.map((row) => -row.amount),
        ]);
        return {
          ...order,
          netBankCash,
          netRevenue: Math.max(0, Math.min(order.finalAmount, netBankCash)),
        };
      });
      const current = orders.filter((order) => order.createdAt >= period.start);
      const previous = orders.filter((order) => order.createdAt < period.start);
      const summaryFor = (list: typeof orders) => {
        const netRevenue = sum(list.map((order) => order.netRevenue));
        const revenueOrders = list.filter((order) => order.netRevenue > 0).length;
        return {
          netRevenue,
          netBankCash: sum(list.map((order) => order.netBankCash)),
          totalOrders: list.length,
          completedOrders: list.filter((order) => order.status === 'COMPLETED').length,
          cancelledOrders: list.filter((order) => order.status.startsWith('CANCELLED')).length,
          refundedOrders: list.filter((order) =>
            (['PARTIALLY_REFUNDED', 'REFUNDED'] as PaymentStatus[]).includes(order.paymentStatus),
          ).length,
          averageOrderValue: revenueOrders
            ? integer(BigInt(netRevenue) / BigInt(revenueOrders))
            : 0,
        };
      };
      const summary = summaryFor(current);
      const prior = summaryFor(previous);
      const comparison = Object.fromEntries(
        Object.entries(summary).map(([key, value]) => {
          const previousValue = prior[key as keyof typeof prior];
          return [
            key,
            previousValue === 0
              ? null
              : Math.round(((value - previousValue) / previousValue) * 10000) / 100,
          ];
        }),
      );
      const revenueSeries = period.buckets.map((key) => {
        const list = current.filter((order) => bucket(order.createdAt, period.monthly) === key);
        return {
          bucket: key,
          netRevenue: sum(list.map((order) => order.netRevenue)),
          netBankCash: sum(list.map((order) => order.netBankCash)),
          orderCount: list.length,
        };
      });
      const ordersByStatus = statuses.map((status) => {
        const list = current.filter((order) => statusGroup(order.status) === status);
        return {
          status,
          orderCount: list.length,
          totalAmount: sum(list.map((order) => order.finalAmount)),
        };
      });
      const revenueByCategory = categories.map((category) => ({
        category,
        revenue: 0,
        unitsSold: 0,
      }));
      const products = new Map<
        string,
        { productId: string; titleVi: string; titleEn: string; unitsSold: number; revenue: number }
      >();
      for (const order of current) {
        if (order.netRevenue <= 0) continue;
        const weight = order.items.reduce(
          (total, item) => total + BigInt(item.unitPrice) * BigInt(item.quantity),
          0n,
        );
        let allocated = 0;
        let cumulative = 0n;
        for (const item of order.items) {
          cumulative += BigInt(item.unitPrice) * BigInt(item.quantity);
          const target = weight ? integer((BigInt(order.netRevenue) * cumulative) / weight) : 0;
          const revenue = target - allocated;
          allocated = target;
          const product = item.variant.product;
          const category = revenueByCategory.find(
            (row) =>
              row.category ===
              (item.comboId
                ? 'COMBO'
                : product.category.code === 'ACCESSORY'
                  ? 'OTHER'
                  : product.category.code),
          )!;
          category.revenue = sum([category.revenue, revenue]);
          category.unitsSold = sum([category.unitsSold, item.quantity]);
          const result = products.get(product.id) ?? {
            productId: product.id,
            titleVi: product.titleVi,
            titleEn: product.titleEn,
            unitsSold: 0,
            revenue: 0,
          };
          result.revenue = sum([result.revenue, revenue]);
          result.unitsSold = sum([result.unitsSold, item.quantity]);
          products.set(product.id, result);
        }
      }
      const leaders = [...products.values()]
        .sort(
          (a, b) =>
            b.unitsSold - a.unitsSold ||
            b.revenue - a.revenue ||
            a.productId.localeCompare(b.productId),
        )
        .slice(0, 6);
      const stock = await tx.productVariant.findMany({
        where: { productId: { in: leaders.map((row) => row.productId) }, isActive: true },
        select: { productId: true, stockQuantity: true, lowStockThreshold: true },
      });
      const topProducts = leaders.map((product) => {
        const variants = stock.filter((row) => row.productId === product.productId);
        return {
          ...product,
          currentStock: sum(variants.map((row) => row.stockQuantity)),
          lowStock:
            !variants.length || variants.some((row) => row.stockQuantity <= row.lowStockThreshold),
        };
      });
      const createdQrOrders = current.length;
      const paidOrdersList = current.filter(
        (order) =>
          order.paidAt !== null ||
          (['PAID', 'PARTIALLY_REFUNDED', 'REFUNDED'] as PaymentStatus[]).includes(
            order.paymentStatus,
          ),
      );
      const paidOrders = paidOrdersList.length;
      const expiredOrders = current.filter((order) => order.status === 'CANCELLED_EXPIRED').length;
      const qrFunnel = {
        createdQrOrders,
        paidOrders,
        expiredOrders,
        conversionRate: createdQrOrders
          ? Math.round((paidOrders / createdQrOrders) * 10000) / 100
          : 0,
      };
      const customerKey = (o: {
        userId: string | null;
        customerPhone: string;
        customerEmail: string | null;
      }) =>
        o.userId
          ? `u:${o.userId}`
          : o.customerPhone
            ? `p:${o.customerPhone.trim()}`
            : `e:${(o.customerEmail ?? '').trim().toLowerCase()}`;
      const seenBefore = new Set(priorCustomers.map(customerKey));
      const currentCustomerOrders = new Map<string, number>();
      for (const order of current) {
        if (order.status.startsWith('CANCELLED')) continue;
        const key = customerKey(order);
        currentCustomerOrders.set(key, (currentCustomerOrders.get(key) ?? 0) + 1);
      }
      let returningCustomers = 0;
      let newCustomers = 0;
      for (const [key, count] of currentCustomerOrders.entries()) {
        if (seenBefore.has(key) || count > 1) returningCustomers += 1;
        else newCustomers += 1;
      }
      const uniqueCustomers = newCustomers + returningCustomers;
      const freeShipOrders = paidOrdersList.filter((o) => o.isFreeShipApplied).length;
      const customerMetrics = {
        uniqueCustomers,
        newCustomers,
        returningCustomers,
        repeatRate: uniqueCustomers
          ? Math.round((returningCustomers / uniqueCustomers) * 10000) / 100
          : 0,
        freeShipOrders,
        freeShipRate: paidOrders ? Math.round((freeShipOrders / paidOrders) * 10000) / 100 : 0,
      };
      const voucherOrders = paidOrdersList.filter((o) => Boolean(o.voucherId)).length;
      const pointsOrders = paidOrdersList.filter((o) => o.pointsUsed > 0).length;
      const totalDiscountAmount = sum(paidOrdersList.map((o) => o.discountAmount));
      const totalPointsUsed = sum(paidOrdersList.map((o) => o.pointsUsed));
      const grossPaidRevenue = sum([summary.netRevenue, totalDiscountAmount]);
      const voucherMap = new Map<
        string,
        { voucherId: string; code: string; uses: number; totalDiscount: number; netRevenue: number }
      >();
      for (const order of paidOrdersList) {
        if (!order.voucher) continue;
        const entry = voucherMap.get(order.voucher.id) ?? {
          voucherId: order.voucher.id,
          code: order.voucher.code,
          uses: 0,
          totalDiscount: 0,
          netRevenue: 0,
        };
        entry.uses += 1;
        entry.totalDiscount = sum([entry.totalDiscount, order.discountAmount]);
        entry.netRevenue = sum([entry.netRevenue, order.netRevenue]);
        voucherMap.set(order.voucher.id, entry);
      }
      const promotionMetrics = {
        voucherOrders,
        pointsOrders,
        totalDiscountAmount,
        totalPointsUsed,
        discountRevenueRatio: grossPaidRevenue
          ? Math.round((totalDiscountAmount / grossPaidRevenue) * 10000) / 100
          : 0,
        topVouchers: [...voucherMap.values()]
          .sort((a, b) => b.uses - a.uses || b.netRevenue - a.netRevenue)
          .slice(0, 5),
      };
      return {
        range: period.range,
        year: period.year ?? null,
        from: period.from ?? null,
        to: period.to ?? null,
        granularity: period.monthly ? ('month' as const) : ('day' as const),
        availableYears,
        timeZone: 'Asia/Ho_Chi_Minh' as const,
        period: {
          start: period.start.toISOString(),
          end: period.end.toISOString(),
          previousStart: period.previousStart.toISOString(),
        },
        summary,
        comparison,
        revenueSeries,
        ordersByStatus,
        revenueByCategory,
        topProducts,
        qrFunnel,
        customerMetrics,
        promotionMetrics,
      };
    },
    { isolationLevel: 'RepeatableRead' },
  );
}
