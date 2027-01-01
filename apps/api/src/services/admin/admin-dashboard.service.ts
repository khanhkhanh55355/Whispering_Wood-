import { Prisma } from '@prisma/client';
import { prisma } from '../../lib/prisma';
import { AppError } from '../../lib/errors';
import { publicOrder } from '.././orders.service';
import { buildOrderWhere, orderSavedViewCounts } from '.././staff.service';

export async function dashboard() {
  const now = new Date();
  const thirtyDaysAgo = new Date(now.getTime() - 30 * 86400_000);
  const lowStockWhere: Prisma.ProductVariantWhereInput = {
    isActive: true,
    stockQuantity: { lte: prisma.productVariant.fields.lowStockThreshold },
  };
  const lateOrdersWhere: Prisma.OrderWhereInput = {
    hasOrderItem: true,
    expectedEtaDate: { lt: now },
    status: { in: ['PAID', 'CONFIRMED', 'WAITING_RESTOCK', 'PACKING'] },
  };
  const [
    financeRows,
    totalOrders,
    cancelledOrders,
    refundedOrders,
    unmatchedPayments,
    lowStockRaw,
    lowStockCount,
    lateOrders,
    lateOrdersCount,
    sold30dRows,
    waitlistRows,
  ] = await prisma.$transaction(
    [
      prisma.$queryRaw<{ netRevenue: bigint; netBankCash: bigint }[]>`
        WITH paid AS (SELECT "orderId", SUM(amount)::bigint AS amount FROM "PaymentTransaction" GROUP BY "orderId"),
        returned AS (SELECT "orderId", SUM(amount)::bigint AS amount FROM "RefundRecord" GROUP BY "orderId")
        SELECT COALESCE(SUM(GREATEST(0::bigint,LEAST(o."finalAmount"::bigint,COALESCE(p.amount,0)-COALESCE(r.amount,0)))),0)::bigint AS "netRevenue",
          (COALESCE(SUM(p.amount),0)-COALESCE(SUM(r.amount),0))::bigint AS "netBankCash"
        FROM "Order" o LEFT JOIN paid p ON p."orderId"=o.id LEFT JOIN returned r ON r."orderId"=o.id`,
      prisma.order.count(),
      prisma.order.count({
        where: { status: { in: ['CANCELLED_EXPIRED', 'CANCELLED_BY_USER', 'CANCELLED_BY_ADMIN'] } },
      }),
      prisma.order.count({ where: { paymentStatus: { in: ['PARTIALLY_REFUNDED', 'REFUNDED'] } } }),
      prisma.unmatchedPayment.count({ where: { status: 'UNMATCHED' } }),
      prisma.productVariant.findMany({
        where: lowStockWhere,
        select: {
          id: true,
          productId: true,
          sku: true,
          nameVi: true,
          stockQuantity: true,
          lowStockThreshold: true,
          product: { select: { titleVi: true, titleEn: true } },
        },
        orderBy: { stockQuantity: 'asc' },
        take: 20,
      }),
      prisma.productVariant.count({ where: lowStockWhere }),
      prisma.order.findMany({
        where: lateOrdersWhere,
        select: {
          id: true,
          orderCode: true,
          status: true,
          expectedEtaDate: true,
          expectedEtaText: true,
        },
        orderBy: { expectedEtaDate: 'asc' },
        take: 20,
      }),
      prisma.order.count({ where: lateOrdersWhere }),
      prisma.orderItem.groupBy({
        by: ['variantId'],
        where: {
          order: {
            createdAt: { gte: thirtyDaysAgo },
            paymentStatus: { in: ['PAID', 'PARTIALLY_REFUNDED'] },
          },
        },
        _sum: { quantity: true },
        orderBy: { variantId: 'asc' },
      }),
      prisma.backInStockSubscription.groupBy({
        by: ['variantId'],
        where: { notifiedAt: null },
        _count: { _all: true },
        orderBy: { variantId: 'asc' },
      }),
    ],
    { isolationLevel: 'RepeatableRead' },
  );
  const sold30d = new Map(sold30dRows.map((row) => [row.variantId, row._sum?.quantity ?? 0]));
  const waitlist = new Map(
    waitlistRows.map((row) => [
      row.variantId,
      typeof row._count === 'object' && row._count ? (row._count._all ?? 0) : 0,
    ]),
  );
  const waitlistIds = [...waitlist.keys()].filter(
    (id) => (waitlist.get(id) ?? 0) > 0 && !lowStockRaw.some((v) => v.id === id),
  );
  const extraWaitlistVariants = waitlistIds.length
    ? await prisma.productVariant.findMany({
        where: { id: { in: waitlistIds }, isActive: true },
        select: {
          id: true,
          productId: true,
          sku: true,
          nameVi: true,
          stockQuantity: true,
          lowStockThreshold: true,
          product: { select: { titleVi: true, titleEn: true } },
        },
      })
    : [];
  const enrichVariant = (item: (typeof lowStockRaw)[number]) => {
    const soldLast30Days = sold30d.get(item.id) ?? 0;
    const daysOfCover =
      soldLast30Days > 0 ? Math.floor((item.stockQuantity / soldLast30Days) * 30) : null;
    const backInStockWaitlistCount = waitlist.get(item.id) ?? 0;
    return {
      id: item.id,
      productId: item.productId,
      productTitleVi: item.product.titleVi,
      productTitleEn: item.product.titleEn,
      sku: item.sku,
      nameVi: item.nameVi,
      stockQuantity: item.stockQuantity,
      lowStockThreshold: item.lowStockThreshold,
      soldLast30Days,
      daysOfCover,
      backInStockWaitlistCount,
    };
  };
  const lowStock = lowStockRaw.map(enrichVariant);
  const restockQueue = [...lowStock, ...extraWaitlistVariants.map(enrichVariant)]
    .sort(
      (a, b) =>
        b.backInStockWaitlistCount - a.backInStockWaitlistCount ||
        (a.daysOfCover ?? 99999) - (b.daysOfCover ?? 99999) ||
        a.stockQuantity - b.stockQuantity,
    )
    .slice(0, 25);
  const netRevenue = Number(financeRows[0]!.netRevenue),
    netBankCash = Number(financeRows[0]!.netBankCash);
  if (!Number.isSafeInteger(netRevenue) || !Number.isSafeInteger(netBankCash))
    throw new AppError(500, 'METRIC_OVERFLOW', 'Tổng tài chính vượt giới hạn số nguyên an toàn.');
  return {
    netRevenue,
    netBankCash,
    totalOrders,
    cancelledOrders,
    refundedOrders,
    cancellationRate: totalOrders ? cancelledOrders / totalOrders : 0,
    refundRate: totalOrders ? refundedOrders / totalOrders : 0,
    unmatchedPayments,
    lowStock,
    lowStockCount,
    restockQueue,
    lateOrders,
    lateOrdersCount,
  };
}

export async function readOrders(query: {
  page: number;
  limit: number;
  status?: Prisma.OrderWhereInput['status'];
  q?: string;
  overdueEta?: boolean;
  from?: string;
  to?: string;
}) {
  const where = buildOrderWhere(query);
  const [[rows, total], counts] = await Promise.all([
    prisma.$transaction([
      prisma.order.findMany({
        where,
        include: { items: true },
        orderBy: [{ createdAt: 'desc' }, { id: 'asc' }],
        skip: (query.page - 1) * query.limit,
        take: query.limit,
      }),
      prisma.order.count({ where }),
    ]),
    orderSavedViewCounts(query),
  ]);
  return {
    data: rows.map(publicOrder),
    meta: { page: query.page, limit: query.limit, total },
    counts,
  };
}

export async function readOrder(id: string) {
  const order = await prisma.order.findUnique({ where: { id }, include: { items: true } });
  if (!order) throw new AppError(404, 'ORDER_LOOKUP_NOT_FOUND', 'Không tìm thấy đơn hàng.');
  return publicOrder(order);
}

const OFFSET_VN_MS = 7 * 3600_000;
function dateBoundsVn(from?: string, to?: string): Prisma.DateTimeFilter | undefined {
  if (!from && !to) return undefined;
  const filter: Prisma.DateTimeFilter = {};
  if (from) {
    const [y, m, d] = from.split('-').map(Number);
    filter.gte = new Date(Date.UTC(y!, m! - 1, d!) - OFFSET_VN_MS);
  }
  if (to) {
    const [y, m, d] = to.split('-').map(Number);
    filter.lt = new Date(Date.UTC(y!, m! - 1, d! + 1) - OFFSET_VN_MS);
  }
  return filter;
}

export async function listAuditLogs(query: {
  page: number;
  limit: number;
  q?: string;
  action?: string;
  entityType?: string;
  actorRole?: 'ADMIN' | 'STAFF' | 'MEMBER';
  from?: string;
  to?: string;
}) {
  const createdAt = dateBoundsVn(query.from, query.to);
  const term = query.q?.trim();
  const where: Prisma.AuditLogWhereInput = {
    ...(query.action ? { action: { contains: query.action, mode: 'insensitive' } } : {}),
    ...(query.entityType ? { entityType: { equals: query.entityType, mode: 'insensitive' } } : {}),
    ...(query.actorRole ? { actorRole: query.actorRole } : {}),
    ...(createdAt ? { createdAt } : {}),
    ...(term
      ? {
          OR: [
            { action: { contains: term, mode: 'insensitive' } },
            { entityType: { contains: term, mode: 'insensitive' } },
            { entityId: { contains: term, mode: 'insensitive' } },
            { reason: { contains: term, mode: 'insensitive' } },
            { ipAddress: { contains: term, mode: 'insensitive' } },
          ],
        }
      : {}),
  };
  const [data, total] = await prisma.$transaction([
    prisma.auditLog.findMany({
      where,
      orderBy: { createdAt: 'desc' },
      skip: (query.page - 1) * query.limit,
      take: query.limit,
    }),
    prisma.auditLog.count({ where }),
  ]);
  return { data, meta: { page: query.page, limit: query.limit, total } };
}
export { exportOrdersCsv } from '../staff.service';
