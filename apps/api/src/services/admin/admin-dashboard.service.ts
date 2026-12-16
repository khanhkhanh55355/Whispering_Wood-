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
    payments,
    refunds,
    orders,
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
      prisma.paymentTransaction.groupBy({
        by: ['orderId'],
        _sum: { amount: true },
        orderBy: { orderId: 'asc' },
      }),
      prisma.refundRecord.groupBy({
        by: ['orderId'],
        _sum: { amount: true },
        orderBy: { orderId: 'asc' },
      }),
      prisma.order.findMany({ select: { id: true, finalAmount: true } }),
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
  const paid = new Map(payments.map((row) => [row.orderId, row._sum?.amount ?? 0]));
  const returned = new Map(refunds.map((row) => [row.orderId, row._sum?.amount ?? 0]));
  const netRevenue = orders.reduce(
    (sum, order) =>
      sum +
      Math.max(
        0,
        Math.min(order.finalAmount, (paid.get(order.id) ?? 0) - (returned.get(order.id) ?? 0)),
      ),
    0,
  );
  const netBankCash =
    payments.reduce((sum, row) => sum + (row._sum?.amount ?? 0), 0) -
    refunds.reduce((sum, row) => sum + (row._sum?.amount ?? 0), 0);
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

export async function listAuditLogs(page: number, limit: number) {
  const [data, total] = await prisma.$transaction([
    prisma.auditLog.findMany({
      orderBy: { createdAt: 'desc' },
      skip: (page - 1) * limit,
      take: limit,
    }),
    prisma.auditLog.count(),
  ]);
  return { data, meta: { page, limit, total } };
}
export { exportOrdersCsv } from '../staff.service';
