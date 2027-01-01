import type { Prisma, User } from '@prisma/client';
import type { z } from 'zod';
import { prisma } from '../lib/prisma';
import { AppError } from '../lib/errors';
import { logger } from '../lib/logger';
import { lockOrder, publicOrder } from './orders.service';
import { reserveInventory } from './inventory.service';
import { stockMode, variantPrice } from './catalog.service';
import { publicUser } from './auth.service';
import { saveAddressInTransaction } from './me.service';
import { sendEmail } from '../integrations/resend.adapter';
import { countDeckQuantity } from './pricing.service';
import { spxTrackingUrl } from '../integrations/shipping.adapter';
import type {
  staffOrderQuery,
  staffInventoryQuery,
  staffProductQuery,
  shippingInfoSchema,
  etaSchema,
  customerPatchSchema,
} from '../validators/staff.schema';

const beforeShipping = [
  'PENDING_PAYMENT',
  'PENDING_RECONCILE',
  'PAID',
  'CONFIRMED',
  'WAITING_RESTOCK',
  'PACKING',
];
function staffRole(actor: User) {
  if (actor.role !== 'STAFF' || actor.mustChangePassword || actor.isDeleted || actor.isSuspended)
    throw new AppError(403, 'AUTH_FORBIDDEN', 'Chỉ Staff được thực hiện thao tác vận hành.');
}
async function audit(
  tx: Prisma.TransactionClient,
  actor: User,
  action: string,
  entityType: string,
  entityId: string,
  before: Prisma.InputJsonValue,
  after: Prisma.InputJsonValue,
  reason?: string,
) {
  await tx.auditLog.create({
    data: {
      actorId: actor.id,
      actorRole: actor.role,
      action,
      entityType,
      entityId,
      beforeJson: before,
      afterJson: after,
      reason,
    },
  });
}
async function notify(
  template: 'ORDER_SHIPPED' | 'ORDER_ETA_DELAYED',
  email: string | null,
  data: Record<string, string | number | null | undefined>,
) {
  if (email)
    try {
      await sendEmail(template, email, data);
    } catch {
      logger.error('order_email_failed');
    }
}
export async function dashboard() {
  const [awaitingConfirmation, lateOrders, openLiveChats, openTickets] = await prisma.$transaction([
    prisma.order.count({ where: { status: 'PAID' } }),
    prisma.order.count({
      where: {
        hasOrderItem: true,
        expectedEtaDate: { lt: new Date() },
        status: { in: ['PAID', 'CONFIRMED', 'WAITING_RESTOCK', 'PACKING'] },
      },
    }),
    prisma.supportConversation.count({
      where: { type: 'LIVE_CHAT', status: { in: ['OPEN', 'IN_PROGRESS'] } },
    }),
    prisma.supportConversation.count({
      where: { type: 'ORDER_TICKET', status: { in: ['OPEN', 'IN_PROGRESS'] } },
    }),
  ]);
  return { awaitingConfirmation, lateOrders, openLiveChats, openTickets };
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
export function buildOrderWhere(query: {
  status?: Prisma.OrderWhereInput['status'];
  q?: string;
  overdueEta?: boolean;
  from?: string;
  to?: string;
}): Prisma.OrderWhereInput {
  const createdAt = dateBoundsVn(query.from, query.to);
  const q = query.q?.trim();
  const base: Prisma.OrderWhereInput = {
    ...(query.status ? { status: query.status } : {}),
    ...(createdAt ? { createdAt } : {}),
    ...(query.overdueEta
      ? {
          hasOrderItem: true,
          expectedEtaDate: { lt: new Date() },
          status: query.status ?? { in: ['PAID', 'CONFIRMED', 'WAITING_RESTOCK', 'PACKING'] },
        }
      : {}),
    ...(q
      ? {
          OR: [
            { orderCode: { contains: q, mode: 'insensitive' } },
            { customerName: { contains: q, mode: 'insensitive' } },
            { customerPhone: { contains: q } },
            { customerEmail: { contains: q, mode: 'insensitive' } },
            { trackingCode: { contains: q, mode: 'insensitive' } },
          ],
        }
      : {}),
  };
  return base;
}
export async function orderSavedViewCounts(query: { q?: string; from?: string; to?: string }) {
  const baseWhere = buildOrderWhere({ q: query.q, from: query.from, to: query.to });
  const now = new Date();
  const [all, paid, waitingRestock, packing, pendingReconcile, overdueEta] =
    await prisma.$transaction([
      prisma.order.count({ where: baseWhere }),
      prisma.order.count({ where: { ...baseWhere, status: 'PAID' } }),
      prisma.order.count({ where: { ...baseWhere, status: 'WAITING_RESTOCK' } }),
      prisma.order.count({ where: { ...baseWhere, status: 'PACKING' } }),
      prisma.order.count({ where: { ...baseWhere, status: 'PENDING_RECONCILE' } }),
      prisma.order.count({
        where: {
          ...baseWhere,
          hasOrderItem: true,
          expectedEtaDate: { lt: now },
          status: { in: ['PAID', 'CONFIRMED', 'WAITING_RESTOCK', 'PACKING'] },
        },
      }),
    ]);
  return {
    all,
    PAID: paid,
    WAITING_RESTOCK: waitingRestock,
    PACKING: packing,
    PENDING_RECONCILE: pendingReconcile,
    overdueEta,
  };
}
function csvEscapeCell(value: unknown) {
  const raw = String(value ?? '');
  const safe = /^(?:\s*[=+@\-]|[\t\r\n])/.test(raw) ? `'${raw}` : raw;
  return `"${safe.replace(/"/g, '""')}"`;
}
export async function exportOrdersCsv(query: {
  status?: Prisma.OrderWhereInput['status'];
  q?: string;
  overdueEta?: boolean;
  from?: string;
  to?: string;
}) {
  const where = buildOrderWhere(query);
  const rows = await prisma.order.findMany({
    where,
    include: { items: true },
    orderBy: [{ createdAt: 'desc' }, { id: 'asc' }],
    take: 5000,
  });
  const header = [
    'OrderCode',
    'CreatedAt',
    'CustomerName',
    'Phone',
    'Email',
    'Status',
    'PaymentStatus',
    'ShippingMethod',
    'FreeShip',
    'TrackingCode',
    'SubtotalVND',
    'DiscountVND',
    'FinalAmountVND',
    'Items',
  ];
  const lines = [
    header.map(csvEscapeCell).join(','),
    ...rows.map((o) =>
      [
        o.orderCode,
        new Date(o.createdAt).toISOString(),
        o.customerName,
        o.customerPhone,
        o.customerEmail ?? '',
        o.status,
        o.paymentStatus,
        o.shippingMethod,
        o.isFreeShipApplied ? 'YES' : 'NO',
        o.trackingCode ?? '',
        o.subtotal,
        o.discountAmount,
        o.finalAmount,
        o.items.map((i) => `${i.productTitle} (${i.variantName}) x${i.quantity}`).join('; '),
      ]
        .map(csvEscapeCell)
        .join(','),
    ),
  ];
  return Buffer.from('\uFEFF' + lines.join('\r\n'), 'utf8');
}
export async function orders(query: z.infer<typeof staffOrderQuery>) {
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
export async function bulkConfirm(orderIds: string[], actor: User) {
  staffRole(actor);
  const uniqueIds = [...new Set(orderIds)];
  const confirmedIds: string[] = [];
  const confirmedOrders: ReturnType<typeof publicOrder>[] = [];
  const skipped: { id: string; reason: string }[] = [];
  for (const id of uniqueIds) {
    try {
      const updated = await confirm(id, actor);
      confirmedIds.push(id);
      confirmedOrders.push(updated);
    } catch (err) {
      skipped.push({
        id,
        reason: err instanceof AppError ? err.message : 'Không thể xác nhận đơn hàng.',
      });
    }
  }
  return { confirmedIds, confirmedOrders, skipped };
}
export async function orderDetail(id: string) {
  const order = await prisma.order.findUnique({ where: { id }, include: { items: true } });
  if (!order) throw new AppError(404, 'ORDER_LOOKUP_NOT_FOUND', 'Không tìm thấy đơn hàng.');
  return publicOrder(order);
}
export async function confirm(id: string, actor: User) {
  staffRole(actor);
  return prisma.$transaction(async (tx) => {
    const order = await lockOrder(tx, id);
    if (order.status !== 'PAID' || !['PAID', 'PARTIALLY_REFUNDED'].includes(order.paymentStatus))
      throw new AppError(400, 'ORDER_INVALID_TRANSITION', 'Chỉ xác nhận đơn đã thanh toán.');
    const status = order.hasOrderItem ? 'WAITING_RESTOCK' : 'CONFIRMED';
    const updated = await tx.order.update({
      where: { id },
      data: { status },
      include: { items: true },
    });
    await audit(tx, actor, 'ORDER_CONFIRM', 'Order', id, { status: order.status }, { status });
    return publicOrder(updated);
  });
}
export async function pack(id: string, actor: User) {
  staffRole(actor);
  return prisma.$transaction(async (tx) => {
    const order = await lockOrder(tx, id);
    if (order.status === 'PACKING') return publicOrder(order);
    if (
      !['CONFIRMED', 'WAITING_RESTOCK'].includes(order.status) ||
      !['PAID', 'PARTIALLY_REFUNDED'].includes(order.paymentStatus)
    )
      throw new AppError(400, 'ORDER_INVALID_TRANSITION', 'Đơn chưa ở bước có thể đóng gói.');
    await reserveInventory(
      tx,
      order.items.filter((item) => item.stockModeAtBuy !== 'IN_STOCK'),
      order.orderCode,
      actor.id,
    );
    const updated = await tx.order.update({
      where: { id },
      data: { status: 'PACKING' },
      include: { items: true },
    });
    await audit(
      tx,
      actor,
      'ORDER_PACK',
      'Order',
      id,
      { status: order.status },
      { status: 'PACKING' },
    );
    return publicOrder(updated);
  });
}
export async function shippingInfo(
  id: string,
  input: z.infer<typeof shippingInfoSchema>,
  actor: User,
) {
  staffRole(actor);
  return prisma.$transaction(async (tx) => {
    const order = await lockOrder(tx, id);
    if (!beforeShipping.includes(order.status))
      throw new AppError(
        400,
        'ORDER_EDIT_WINDOW_CLOSED',
        'Không thể sửa giao nhận sau khi đã giao vận hoặc hủy đơn.',
      );
    const { reason, ...data } = input;
    const shippingMethod = data.shippingMethod ?? order.shippingMethod;
    const province = (data.province ?? order.province)
      .normalize('NFD')
      .replace(/\p{Diacritic}/gu, '')
      .toLowerCase()
      .replace(/[^a-z]/g, '');
    if (
      shippingMethod === 'EXPRESS_HCM' &&
      !['hcm', 'tphcm', 'hochiminh', 'tphochiminh', 'thanhphohochiminh'].includes(province)
    )
      throw new AppError(
        400,
        'EXPRESS_HCM_OUT_OF_AREA',
        'Hỏa tốc chỉ áp dụng tại TP. Hồ Chí Minh.',
      );
    const deckQuantity = await countDeckQuantity(tx, order.items);
    const updated = await tx.order.update({
      where: { id },
      data: {
        ...data,
        isFreeShipApplied: shippingMethod === 'SPX_STANDARD' && deckQuantity >= 2,
      },
      include: { items: true },
    });
    await audit(
      tx,
      actor,
      'ORDER_SHIPPING_INFO_UPDATE',
      'Order',
      id,
      {
        customerName: order.customerName,
        customerPhone: order.customerPhone,
        province: order.province,
        district: order.district,
        ward: order.ward,
        street: order.street,
        shippingMethod: order.shippingMethod,
      },
      JSON.parse(JSON.stringify(data)),
      reason,
    );
    return publicOrder(updated);
  });
}
export async function ship(id: string, actor: User, trackingCode?: string) {
  staffRole(actor);
  const result = await prisma.$transaction(async (tx) => {
    const order = await lockOrder(tx, id);
    if (order.status === 'SHIPPING' && (order.trackingCode ?? undefined) === trackingCode)
      return { order, changed: false };
    if (order.status !== 'PACKING' || !['PAID', 'PARTIALLY_REFUNDED'].includes(order.paymentStatus))
      throw new AppError(
        400,
        'ORDER_INVALID_TRANSITION',
        'Chỉ giao vận đơn đã đóng gói và thanh toán.',
      );
    if ((order.shippingMethod === 'SPX_STANDARD') !== Boolean(trackingCode))
      throw new AppError(
        400,
        'VALIDATION_ERROR',
        'Đơn SPX cần mã vận đơn; đơn hỏa tốc dùng bước giao hỏa tốc.',
      );
    const updated = await tx.order.update({
      where: { id },
      data: {
        status: 'SHIPPING',
        trackingCode,
        trackingUrl: trackingCode ? spxTrackingUrl(trackingCode) : null,
        shippedAt: new Date(),
      },
      include: { items: true },
    });
    await audit(
      tx,
      actor,
      'ORDER_SHIP',
      'Order',
      id,
      { status: order.status },
      { status: 'SHIPPING', trackingCode: trackingCode ?? null },
    );
    return { order: updated, changed: true };
  });
  if (result.changed)
    await notify('ORDER_SHIPPED', result.order.customerEmail, {
      orderCode: result.order.orderCode,
      trackingCode: result.order.trackingCode,
      trackingUrl: result.order.trackingUrl,
    });
  return publicOrder(result.order);
}
export async function delayEta(id: string, input: z.infer<typeof etaSchema>, actor: User) {
  staffRole(actor);
  const result = await prisma.$transaction(async (tx) => {
    const order = await lockOrder(tx, id);
    if (
      !order.hasOrderItem ||
      !['PAID', 'CONFIRMED', 'WAITING_RESTOCK', 'PACKING'].includes(order.status)
    )
      throw new AppError(
        400,
        'ORDER_INVALID_TRANSITION',
        'Chỉ cập nhật ETA đơn Order đang chờ giao.',
      );
    const updated = await tx.order.update({
      where: { id },
      data: {
        expectedEtaDate: input.expectedEtaDate,
        expectedEtaText: input.expectedEtaText,
        etaDelayReason: input.reason,
      },
      include: { items: true },
    });
    await audit(
      tx,
      actor,
      'ORDER_ETA_DELAY',
      'Order',
      id,
      {
        expectedEtaDate: order.expectedEtaDate?.toISOString() ?? null,
        expectedEtaText: order.expectedEtaText,
      },
      {
        expectedEtaDate: input.expectedEtaDate.toISOString(),
        expectedEtaText: input.expectedEtaText,
      },
      input.reason,
    );
    return { order: updated, oldEta: order.expectedEtaText };
  });
  await notify('ORDER_ETA_DELAYED', result.order.customerEmail, {
    orderCode: result.order.orderCode,
    oldEta: result.oldEta,
    expectedEtaText: input.expectedEtaText,
    reason: input.reason,
  });
  return publicOrder(result.order);
}
export async function inventory(query: z.infer<typeof staffInventoryQuery>) {
  const now = new Date();
  const andConditions: Prisma.ProductVariantWhereInput[] = [];
  if (query.q) {
    andConditions.push({
      OR: [
        { sku: { contains: query.q, mode: 'insensitive' } },
        { nameVi: { contains: query.q, mode: 'insensitive' } },
        { product: { titleVi: { contains: query.q, mode: 'insensitive' } } },
        { product: { titleEn: { contains: query.q, mode: 'insensitive' } } },
      ],
    });
  }
  if (query.stockMode === 'IN_STOCK') {
    andConditions.push({ isActive: true, isPreOrder: false, stockQuantity: { gt: 0 } });
  } else if (query.stockMode === 'PRE_ORDER') {
    andConditions.push({ isActive: true, isPreOrder: true });
  } else if (query.stockMode === 'ORDER') {
    andConditions.push({
      isActive: true,
      isPreOrder: false,
      stockQuantity: { lte: 0 },
      allowOrder: true,
    });
  } else if (query.stockMode === 'OUT_OF_STOCK') {
    andConditions.push({
      OR: [
        { isActive: false },
        { isPreOrder: false, stockQuantity: { lte: 0 }, allowOrder: false },
      ],
    });
  }
  const where: Prisma.ProductVariantWhereInput = andConditions.length ? { AND: andConditions } : {};
  const [rows, total] = await prisma.$transaction([
    prisma.productVariant.findMany({
      where,
      select: {
        id: true,
        sku: true,
        nameVi: true,
        nameEn: true,
        price: true,
        salePrice: true,
        saleStartAt: true,
        saleEndAt: true,
        stockQuantity: true,
        lowStockThreshold: true,
        allowOrder: true,
        isPreOrder: true,
        isActive: true,
        etaText: true,
        etaDate: true,
        product: {
          select: {
            id: true,
            slug: true,
            titleVi: true,
            titleEn: true,
            isPublished: true,
            media: {
              where: { mediaType: 'IMAGE' },
              orderBy: { sortOrder: 'asc' },
              take: 3,
              select: { url: true, role: true },
            },
          },
        },
      },
      orderBy: { sku: 'asc' },
      skip: (query.page - 1) * query.limit,
      take: query.limit,
    }),
    prisma.productVariant.count({ where }),
  ]);
  return {
    data: rows.map((row) => {
      const cover =
        row.product.media.find((m) => m.role === 'COVER')?.url ?? row.product.media[0]?.url ?? null;
      return {
        ...row,
        product: {
          id: row.product.id,
          slug: row.product.slug,
          titleVi: row.product.titleVi,
          titleEn: row.product.titleEn,
          isPublished: row.product.isPublished,
          coverUrl: cover,
        },
        ...variantPrice(row, now),
        stockMode: stockMode(row),
      };
    }),
    meta: { page: query.page, limit: query.limit, total },
  };
}
function mapStaffVariant<
  T extends {
    price: number;
    salePrice: number | null;
    saleStartAt: Date | null;
    saleEndAt: Date | null;
    stockQuantity: number;
    allowOrder: boolean;
    isPreOrder: boolean;
    isActive: boolean;
  },
>(v: T, now: Date) {
  return { ...v, ...variantPrice(v, now), stockMode: stockMode(v) };
}
export async function products(query: z.infer<typeof staffProductQuery>) {
  const now = new Date();
  const where: Prisma.ProductWhereInput = {
    ...(query.isPublished !== undefined ? { isPublished: query.isPublished } : {}),
    ...(query.category
      ? {
          category: {
            OR: [
              { slug: query.category },
              ...(['TAROT', 'ORACLE', 'LENORMAND', 'ACCESSORY', 'OTHER'].includes(query.category)
                ? [
                    {
                      code: query.category as
                        | 'TAROT'
                        | 'ORACLE'
                        | 'LENORMAND'
                        | 'ACCESSORY'
                        | 'OTHER',
                    },
                  ]
                : []),
            ],
          },
        }
      : {}),
    ...(query.q
      ? {
          OR: [
            { titleVi: { contains: query.q, mode: 'insensitive' } },
            { titleEn: { contains: query.q, mode: 'insensitive' } },
            { slug: { contains: query.q, mode: 'insensitive' } },
            { author: { contains: query.q, mode: 'insensitive' } },
            { publisher: { contains: query.q, mode: 'insensitive' } },
            {
              variants: {
                some: {
                  OR: [
                    { sku: { contains: query.q, mode: 'insensitive' } },
                    { nameVi: { contains: query.q, mode: 'insensitive' } },
                  ],
                },
              },
            },
          ],
        }
      : {}),
  };
  const [rows, total] = await prisma.$transaction([
    prisma.product.findMany({
      where,
      include: {
        category: true,
        media: { orderBy: { sortOrder: 'asc' }, take: 1 },
        variants: { orderBy: { sortOrder: 'asc' } },
      },
      orderBy: [{ updatedAt: 'desc' }, { id: 'asc' }],
      skip: (query.page - 1) * query.limit,
      take: query.limit,
    }),
    prisma.product.count({ where }),
  ]);
  return {
    data: rows.map((row) => ({
      ...row,
      variants: row.variants.map((v) => mapStaffVariant(v, now)),
    })),
    meta: { page: query.page, limit: query.limit, total },
  };
}
export async function productDetail(id: string) {
  const now = new Date();
  const product = await prisma.product.findUnique({
    where: { id },
    include: {
      category: true,
      translations: true,
      media: { orderBy: { sortOrder: 'asc' } },
      tags: { include: { tag: true } },
      variants: { orderBy: { sortOrder: 'asc' } },
    },
  });
  if (!product) throw new AppError(404, 'PRODUCT_NOT_FOUND', 'Không tìm thấy sản phẩm.');
  return { ...product, variants: product.variants.map((v) => mapStaffVariant(v, now)) };
}
export async function customer(id: string) {
  const user = await prisma.user.findFirst({
    where: { id, role: 'MEMBER', isDeleted: false },
    include: { addresses: { orderBy: { createdAt: 'asc' } } },
  });
  if (!user) throw new AppError(404, 'ACCOUNT_NOT_FOUND', 'Không tìm thấy thành viên.');
  return { ...publicUser(user), addresses: user.addresses };
}
export async function updateCustomer(
  id: string,
  input: z.infer<typeof customerPatchSchema>,
  actor: User,
) {
  staffRole(actor);
  return prisma.$transaction(async (tx) => {
    await tx.$queryRaw`SELECT id FROM "User" WHERE id = ${id}::uuid FOR UPDATE`;
    const before = await tx.user.findFirst({ where: { id, role: 'MEMBER', isDeleted: false } });
    if (!before) throw new AppError(404, 'ACCOUNT_NOT_FOUND', 'Không tìm thấy thành viên.');
    if (before.deletionScheduledAt)
      throw new AppError(
        400,
        'ACCOUNT_PENDING_DELETION',
        'Tài khoản đang trong hàng chờ xóa; vui lòng nhờ Admin khôi phục trước khi chỉnh sửa.',
      );
    const { address, addressId, addressPatch, reason, ...profile } = input;
    const user = await tx.user.update({ where: { id }, data: profile });
    if (address) await saveAddressInTransaction(tx, id, address);
    if (addressPatch && addressId) {
      if (!(await tx.address.findFirst({ where: { id: addressId, userId: id } })))
        throw new AppError(404, 'ADDRESS_NOT_FOUND', 'Không tìm thấy địa chỉ của thành viên.');
      if (addressPatch.isDefault)
        await tx.address.updateMany({ where: { userId: id }, data: { isDefault: false } });
      await tx.address.update({ where: { id: addressId }, data: addressPatch });
    }
    const addresses = await tx.address.findMany({
      where: { userId: id },
      orderBy: { createdAt: 'asc' },
    });
    await audit(
      tx,
      actor,
      'CUSTOMER_PROFILE_UPDATE',
      'User',
      id,
      {
        fullName: before.fullName,
        phone: before.phone,
        birthday: before.birthday?.toISOString() ?? null,
      },
      JSON.parse(JSON.stringify({ ...profile, address, addressId, addressPatch })),
      reason,
    );
    return { ...publicUser(user), addresses };
  });
}
