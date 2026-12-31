import { randomUUID } from 'node:crypto';
import type { SupportConversation, User } from '@prisma/client';
import type { z } from 'zod';
import { prisma } from '../lib/prisma';
import { hashToken } from '../lib/crypto';
import { AppError } from '../lib/errors';
import { logger } from '../lib/logger';
import { canAccessOrder, lockedUser, lockOrder } from './orders.service';
import { guestTicketToken, validGuestTicketToken } from '../lib/guest-order-token';
import { sendEmail } from '../integrations/resend.adapter';
import {
  cloudinaryAsset,
  confirmCloudinaryAssets,
  rememberCloudinaryAssets,
  signMediaUpload,
} from '../integrations/cloudinary.adapter';
import type {
  sessionSchema,
  messageSchema,
  ticketSchema,
  mediaSignSchema,
  messageQuerySchema,
  inboxQuerySchema,
  conversationPatchSchema,
} from '../validators/support.schema';

const conversationView = (value: SupportConversation) => {
  const { guestSessionToken: _token, pendingMediaSignatures: _pending, ...safe } = value;
  return safe;
};
export const ticketWindowOpen = (order: { status: string; completedAt: Date | null }) =>
  order.completedAt
    ? Date.now() - order.completedAt.getTime() <= 24 * 3600000
    : order.status !== 'COMPLETED';
function customerRole(user?: User) {
  if (user && (user.role !== 'MEMBER' || user.mustChangePassword))
    throw new AppError(403, 'AUTH_FORBIDDEN', 'Chỉ thành viên được thực hiện thao tác này.');
}
const UUID_V4 = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

export async function hasActiveGuestLiveChat(token?: string): Promise<boolean> {
  if (!token || !UUID_V4.test(token)) return false;
  const existing = await prisma.supportConversation.findFirst({
    where: { guestSessionToken: hashToken(token), userId: null, type: 'LIVE_CHAT' },
    select: { id: true },
  });
  return Boolean(existing);
}

export async function openSession(
  input: z.infer<typeof sessionSchema>,
  user?: User,
  token?: string,
) {
  customerRole(user);
  return prisma.$transaction(async (tx) => {
    if (user) await lockedUser(tx, user);
    if (
      input.contextProductId &&
      !(await tx.product.findFirst({ where: { id: input.contextProductId, isPublished: true } }))
    )
      throw new AppError(404, 'PRODUCT_NOT_FOUND', 'Không tìm thấy sản phẩm.');
    const tokenHash = !user && token && UUID_V4.test(token) ? hashToken(token) : null;
    let conversation = user
      ? await tx.supportConversation.findFirst({
          where: { userId: user.id, type: 'LIVE_CHAT', status: { not: 'CLOSED' } },
          orderBy: { createdAt: 'desc' },
        })
      : tokenHash
        ? await tx.supportConversation.findFirst({
            where: { guestSessionToken: tokenHash, userId: null, type: 'LIVE_CHAT' },
          })
        : null;
    if (!user && token && !conversation)
      throw new AppError(401, 'CHAT_SESSION_INVALID', 'Phiên chat không hợp lệ.');
    let rawGuestToken: string | null = user ? null : (token ?? null);
    if (!conversation) {
      rawGuestToken = user ? null : randomUUID();
      conversation = await tx.supportConversation.create({
        data: {
          type: 'LIVE_CHAT',
          userId: user?.id,
          guestSessionToken: rawGuestToken ? hashToken(rawGuestToken) : null,
          contextProductId: input.contextProductId,
          guestContact: input.guestContact,
        },
      });
    } else if (input.contextProductId || input.guestContact)
      conversation = await tx.supportConversation.update({
        where: { id: conversation.id },
        data: { contextProductId: input.contextProductId, guestContact: input.guestContact },
      });
    return {
      conversationId: conversation.id,
      guestSessionToken: rawGuestToken,
      status: conversation.status,
    };
  });
}
async function liveConversation(user?: User, token?: string) {
  customerRole(user);
  const conversation = user
    ? await prisma.supportConversation.findFirst({
        where: { userId: user.id, type: 'LIVE_CHAT', status: { not: 'CLOSED' } },
        orderBy: { createdAt: 'desc' },
      })
    : token && UUID_V4.test(token)
      ? await prisma.supportConversation.findFirst({
          where: { guestSessionToken: hashToken(token), userId: null, type: 'LIVE_CHAT' },
        })
      : null;
  if (!conversation) throw new AppError(401, 'CHAT_SESSION_INVALID', 'Phiên chat không hợp lệ.');
  return conversation;
}
export async function validateChatAccess(user?: User, token?: string) {
  return liveConversation(user, token);
}
export async function messages(conversationId: string, query: z.infer<typeof messageQuerySchema>) {
  if (
    query.before &&
    !(await prisma.supportMessage.findFirst({ where: { id: query.before, conversationId } }))
  )
    throw new AppError(400, 'VALIDATION_ERROR', 'Mốc tin nhắn không hợp lệ.');
  return (
    await prisma.supportMessage.findMany({
      where: { conversationId },
      orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
      take: query.limit,
      ...(query.before ? { cursor: { id: query.before }, skip: 1 } : {}),
    })
  ).reverse();
}
export async function liveMessages(
  query: z.infer<typeof messageQuerySchema>,
  user?: User,
  token?: string,
) {
  return messages((await liveConversation(user, token)).id, query);
}
async function appendMessage(
  conversationId: string,
  input: z.infer<typeof messageSchema>,
  sender: 'CUSTOMER' | 'STAFF',
  user?: User,
) {
  return prisma
    .$transaction(async (tx) => {
      if (user && sender === 'CUSTOMER') await lockedUser(tx, user);
      await tx.$queryRaw`SELECT id FROM "SupportConversation" WHERE id = ${conversationId}::uuid FOR UPDATE`;
      const conversation = await tx.supportConversation.findUnique({
        where: { id: conversationId },
      });
      if (!conversation)
        throw new AppError(404, 'CONVERSATION_NOT_FOUND', 'Không tìm thấy hội thoại.');
      if (conversation.status === 'CLOSED')
        throw new AppError(400, 'CONVERSATION_CLOSED', 'Hội thoại đã đóng.');
      if (input.attachments?.length) {
        const previous = await tx.supportMessage.findMany({
          where: { conversationId },
          select: { attachments: true },
        });
        const used = previous.reduce(
          (sum, message) =>
            sum + (Array.isArray(message.attachments) ? message.attachments.length : 0),
          0,
        );
        if (used + input.attachments.length > (conversation.type === 'ORDER_TICKET' ? 10 : 15))
          throw new AppError(
            400,
            'ATTACHMENT_LIMIT_REACHED',
            'Ticket tối đa 10 tệp; Live Chat tối đa 15 tệp trong toàn bộ trao đổi.',
          );
      }
      await rememberCloudinaryAssets(tx, input.attachments ?? []);
      const message = await tx.supportMessage.create({
        data: {
          conversationId,
          senderType: sender,
          senderId: user?.id,
          body: input.body,
          attachments: input.attachments,
        },
      });
      await tx.supportConversation.update({
        where: { id: conversationId },
        data: {
          lastMessageAt: message.createdAt,
          pendingMediaSignatures: pendingSignatures(conversation).filter(
            (p) => !input.attachments?.some((url) => cloudinaryAsset(url)?.publicId === p.publicId),
          ),
        },
      });
      if (sender === 'STAFF' && user)
        await tx.auditLog.create({
          data: {
            actorId: user.id,
            actorRole: user.role,
            action: 'SUPPORT_REPLY',
            entityType: 'SupportConversation',
            entityId: conversationId,
            afterJson: { messageId: message.id },
          },
        });
      return message;
    })
    .then((message) => {
      confirmCloudinaryAssets(input.attachments ?? []);
      return message;
    });
}
export async function sendLiveMessage(
  input: z.infer<typeof messageSchema>,
  user?: User,
  token?: string,
) {
  return appendMessage((await liveConversation(user, token)).id, input, 'CUSTOMER', user);
}
export async function createTicket(
  input: z.infer<typeof ticketSchema>,
  user?: User,
  headerOrderToken?: string,
) {
  customerRole(user);
  return prisma
    .$transaction(async (tx) => {
      const found = await tx.order.findUnique({
        where: { orderCode: input.orderCode },
        select: { id: true },
      });
      if (!found) throw new AppError(404, 'ORDER_LOOKUP_NOT_FOUND', 'Không tìm thấy đơn hàng.');
      const order = await lockOrder(tx, found.id);
      if (user) await lockedUser(tx, user);
      if (!user && order.userId)
        throw new AppError(
          403,
          'AUTH_FORBIDDEN',
          'Đơn hàng thuộc tài khoản thành viên; vui lòng đăng nhập.',
        );
      if (!canAccessOrder(order, user, input.contact, headerOrderToken ?? input.guestOrderToken))
        throw new AppError(403, 'AUTH_FORBIDDEN', 'Không có quyền truy cập đơn hàng.');
      if (!ticketWindowOpen(order))
        throw new AppError(
          400,
          'TICKET_WINDOW_EXPIRED_24H',
          'Đơn đã qua 24 giờ hỗ trợ; vui lòng liên hệ Fanpage hoặc Live Chat.',
        );
      const [total, open] = await Promise.all([
        tx.supportConversation.count({ where: { orderId: order.id, type: 'ORDER_TICKET' } }),
        tx.supportConversation.count({
          where: {
            orderId: order.id,
            type: 'ORDER_TICKET',
            status: { in: ['OPEN', 'IN_PROGRESS'] },
          },
        }),
      ]);
      if (total >= 3 || open >= 1)
        throw new AppError(409, 'TICKET_LIMIT_REACHED', 'Đơn hàng đã đạt giới hạn Ticket hỗ trợ.');
      await rememberCloudinaryAssets(tx, input.attachments ?? []);
      const ticket = await tx.supportConversation.create({
        data: {
          type: 'ORDER_TICKET',
          ticketCode: `TK${randomUUID().replace(/-/g, '').toUpperCase()}`,
          userId: user?.id,
          guestContact: user ? null : input.contact,
          orderId: order.id,
          subject: input.subject,
          messages: {
            create: {
              senderType: 'CUSTOMER',
              senderId: user?.id,
              body: input.body,
              attachments: input.attachments,
            },
          },
        },
      });
      return {
        ...conversationView(ticket),
        isTicketWindowOpen: true,
        guestTicketToken: user ? null : guestTicketToken(ticket),
      };
    })
    .then((ticket) => {
      confirmCloudinaryAssets(input.attachments ?? []);
      return ticket;
    });
}
interface GuestTicketHeaders {
  orderToken?: string;
  ticketToken?: string;
}
async function ticketAccess(
  ticketCode: string,
  user?: User,
  contact?: string,
  orderToken?: string,
  ticketToken?: string,
) {
  const conversation = await prisma.supportConversation.findUnique({
    where: { ticketCode },
    include: { order: true },
  });
  if (!conversation || conversation.type !== 'ORDER_TICKET' || !conversation.order)
    throw new AppError(404, 'CONVERSATION_NOT_FOUND', 'Không tìm thấy Ticket.');
  if (user?.role === 'STAFF' && !user.mustChangePassword) return conversation;
  customerRole(user);
  if (!user && (conversation.userId || conversation.order.userId))
    throw new AppError(
      403,
      'AUTH_FORBIDDEN',
      'Ticket thuộc tài khoản thành viên; vui lòng đăng nhập.',
    );
  if (!user && validGuestTicketToken(conversation, ticketToken)) return conversation;
  if (!canAccessOrder(conversation.order, user, contact, orderToken))
    throw new AppError(403, 'AUTH_FORBIDDEN', 'Không có quyền truy cập Ticket.');
  return conversation;
}
export async function issueGuestTicketToken(
  ticketCode: string,
  input: { contact?: string; guestOrderToken?: string },
  user?: User,
  headerOrderToken?: string,
) {
  if (user)
    throw new AppError(403, 'AUTH_FORBIDDEN', 'Tài khoản thành viên không cần mã truy cập khách.');
  const conversation = await prisma.supportConversation.findUnique({
    where: { ticketCode },
    include: { order: true },
  });
  if (
    !conversation ||
    conversation.type !== 'ORDER_TICKET' ||
    !conversation.order ||
    conversation.userId ||
    conversation.order.userId ||
    !canAccessOrder(
      conversation.order,
      undefined,
      input.contact,
      headerOrderToken ?? input.guestOrderToken,
    )
  )
    throw new AppError(
      404,
      'TICKET_ACCESS_NOT_FOUND',
      'Không tìm thấy Ticket khớp thông tin xác nhận.',
    );
  return { guestTicketToken: guestTicketToken(conversation) };
}
export async function ticketMessages(
  ticketCode: string,
  query: z.infer<typeof messageQuerySchema>,
  user?: User,
  headers?: GuestTicketHeaders,
) {
  return messages(
    (await ticketAccess(ticketCode, user, undefined, headers?.orderToken, headers?.ticketToken)).id,
    query,
  );
}
export async function sendTicketMessage(
  ticketCode: string,
  input: z.infer<typeof messageSchema> & { contact?: string; guestOrderToken?: string },
  user?: User,
  headers?: GuestTicketHeaders,
) {
  const ticket = await ticketAccess(
    ticketCode,
    user,
    input.contact,
    headers?.orderToken ?? input.guestOrderToken,
    headers?.ticketToken,
  );
  return user?.role === 'STAFF'
    ? reply(ticket.id, input, user)
    : appendMessage(ticket.id, input, 'CUSTOMER', user);
}
export async function inbox(query: z.infer<typeof inboxQuerySchema>) {
  const where = {
    type: query.type,
    status: query.status,
    ...(query.q
      ? {
          OR: [
            { guestContact: { contains: query.q, mode: 'insensitive' as const } },
            { ticketCode: { contains: query.q, mode: 'insensitive' as const } },
            { subject: { contains: query.q, mode: 'insensitive' as const } },
            {
              customer: {
                is: {
                  OR: [
                    { fullName: { contains: query.q, mode: 'insensitive' as const } },
                    { email: { contains: query.q, mode: 'insensitive' as const } },
                    { phone: { contains: query.q, mode: 'insensitive' as const } },
                  ],
                },
              },
            },
            { order: { is: { orderCode: { contains: query.q, mode: 'insensitive' as const } } } },
          ],
        }
      : {}),
  };
  const [rows, total] = await prisma.$transaction([
    prisma.supportConversation.findMany({
      where,
      include: {
        order: { select: { orderCode: true, status: true, completedAt: true } },
        customer: { select: { id: true, fullName: true, email: true, phone: true } },
        messages: {
          orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
          take: 1,
          select: { id: true, senderType: true, body: true, attachments: true, createdAt: true },
        },
      },
      orderBy: [{ lastMessageAt: 'desc' }, { id: 'asc' }],
      skip: (query.page - 1) * query.limit,
      take: query.limit,
    }),
    prisma.supportConversation.count({ where }),
  ]);
  const productIds = [
    ...new Set(rows.map((r) => r.contextProductId).filter((id): id is string => Boolean(id))),
  ];
  const products = productIds.length
    ? await prisma.product.findMany({
        where: { id: { in: productIds } },
        select: { id: true, slug: true, titleVi: true, titleEn: true },
      })
    : [];
  const productMap = new Map(products.map((p) => [p.id, p]));
  return {
    data: rows.map(({ messages: lastMessages, ...row }) => ({
      ...conversationView(row),
      participantType: row.userId ? ('MEMBER' as const) : ('GUEST' as const),
      displayName:
        row.customer?.fullName ?? row.guestContact ?? `Khách #${row.id.slice(0, 6).toUpperCase()}`,
      lastMessage: lastMessages[0] ?? null,
      contextProduct: row.contextProductId ? (productMap.get(row.contextProductId) ?? null) : null,
      order: row.order,
      customer: row.customer,
      isTicketWindowOpen: row.order ? ticketWindowOpen(row.order) : null,
    })),
    meta: { page: query.page, limit: query.limit, total },
  };
}
export async function staffMessages(id: string, query: z.infer<typeof messageQuerySchema>) {
  if (!(await prisma.supportConversation.findUnique({ where: { id } })))
    throw new AppError(404, 'CONVERSATION_NOT_FOUND', 'Không tìm thấy hội thoại.');
  return messages(id, query);
}
export async function conversationContext(id: string) {
  const conversation = await prisma.supportConversation.findUnique({
    where: { id },
    include: {
      customer: {
        select: {
          id: true,
          fullName: true,
          email: true,
          phone: true,
          tier: true,
          availablePoints: true,
          lifetimePoints: true,
          createdAt: true,
        },
      },
      order: { select: { id: true, orderCode: true, customerEmail: true, customerPhone: true } },
    },
  });
  if (!conversation) throw new AppError(404, 'CONVERSATION_NOT_FOUND', 'Không tìm thấy hội thoại.');
  const isIdentityVerified = Boolean(
    conversation.userId ||
    (conversation.type === 'ORDER_TICKET' && conversation.orderId && conversation.order),
  );
  const orderWhere = conversation.userId
    ? { userId: conversation.userId }
    : isIdentityVerified
      ? { id: conversation.orderId! }
      : null;
  const allOrders = orderWhere
    ? await prisma.order.findMany({
        where: orderWhere,
        select: {
          id: true,
          orderCode: true,
          status: true,
          paymentStatus: true,
          finalAmount: true,
          trackingCode: true,
          shippingMethod: true,
          createdAt: true,
          completedAt: true,
        },
        orderBy: [{ createdAt: 'desc' }, { id: 'asc' }],
        take: 50,
      })
    : [];
  const paidOrders = allOrders.filter((o) =>
    ['PAID', 'PARTIALLY_REFUNDED'].includes(o.paymentStatus),
  );
  const totalSpent = paidOrders.reduce((sum, o) => sum + o.finalAmount, 0);
  return {
    conversationId: conversation.id,
    participantType: conversation.userId ? ('MEMBER' as const) : ('GUEST' as const),
    customer: conversation.customer,
    guestContact:
      conversation.guestContact ??
      conversation.order?.customerPhone ??
      conversation.order?.customerEmail ??
      null,
    isIdentityVerified,
    totalOrders: allOrders.length,
    totalSpent,
    recentOrders: allOrders.slice(0, 3).map((o) => ({
      ...o,
      isTicketWindowOpen: ticketWindowOpen(o),
    })),
  };
}
export async function reply(id: string, input: z.infer<typeof messageSchema>, actor: User) {
  const message = await appendMessage(id, input, 'STAFF', actor);
  const conversation = await prisma.supportConversation.findUniqueOrThrow({
    where: { id },
    include: { order: true, customer: true },
  });
  const email =
    conversation.order?.customerEmail ?? conversation.customer?.email ?? conversation.guestContact;
  if (conversation.type === 'ORDER_TICKET' && email && /^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) {
    try {
      await sendEmail('TICKET_REPLIED', email, {
        ticketCode: conversation.ticketCode,
        orderCode: conversation.order?.orderCode,
        message: input.body,
      });
    } catch {
      logger.error('ticket_email_failed');
    }
  }
  return message;
}
export async function updateConversation(
  id: string,
  input: z.infer<typeof conversationPatchSchema>,
  actor: User,
) {
  return prisma.$transaction(async (tx) => {
    await tx.$queryRaw`SELECT id FROM "SupportConversation" WHERE id = ${id}::uuid FOR UPDATE`;
    const before = await tx.supportConversation.findUnique({ where: { id } });
    if (!before) throw new AppError(404, 'CONVERSATION_NOT_FOUND', 'Không tìm thấy hội thoại.');
    if (
      input.assignedStaffId &&
      !(await tx.user.findFirst({
        where: { id: input.assignedStaffId, role: 'STAFF', isDeleted: false, isSuspended: false },
      }))
    )
      throw new AppError(400, 'VALIDATION_ERROR', 'Nhân viên được phân công không hợp lệ.');
    const updated = await tx.supportConversation.update({ where: { id }, data: input });
    await tx.auditLog.create({
      data: {
        actorId: actor.id,
        actorRole: actor.role,
        action: 'SUPPORT_UPDATE',
        entityType: 'SupportConversation',
        entityId: id,
        beforeJson: { status: before.status, assignedStaffId: before.assignedStaffId },
        afterJson: { status: updated.status, assignedStaffId: updated.assignedStaffId },
      },
    });
    return conversationView(updated);
  });
}
export async function mediaSignature(
  input: z.infer<typeof mediaSignSchema>,
  user?: User,
  token?: string,
  headers?: GuestTicketHeaders,
) {
  if (input.purpose === 'review') {
    customerRole(user);
    if (!user || !input.productId)
      throw new AppError(
        401,
        'AUTH_INVALID_CREDENTIALS',
        'Cần đăng nhập và chọn sản phẩm để gửi ảnh đánh giá.',
      );
    const bought = await prisma.orderItem.findFirst({
      where: {
        variant: { productId: input.productId },
        order: { userId: user.id, status: 'COMPLETED', paymentStatus: { not: 'REFUNDED' } },
      },
    });
    if (!bought)
      throw new AppError(
        403,
        'REVIEW_PURCHASE_REQUIRED',
        'Chỉ khách đã mua mới được gửi ảnh đánh giá.',
      );
    if (await prisma.review.findFirst({ where: { userId: user.id, productId: input.productId } }))
      throw new AppError(409, 'REVIEW_ALREADY_EXISTS', 'Bạn đã đánh giá sản phẩm này.');
    return signMediaUpload(`whispering/reviews/${user.id}`, input.mimeType, input.sizeBytes);
  }
  if (input.conversationId) {
    const conversation = await prisma.supportConversation.findUnique({
      where: { id: input.conversationId },
    });
    if (!conversation)
      throw new AppError(404, 'CONVERSATION_NOT_FOUND', 'Không tìm thấy hội thoại.');
    if (user?.role === 'STAFF' && !user.mustChangePassword) {
      /* Staff operates through the same signed upload endpoint. */
    } else if (conversation.type === 'ORDER_TICKET' && conversation.ticketCode)
      await ticketAccess(
        conversation.ticketCode,
        user,
        input.contact,
        headers?.orderToken ?? input.guestOrderToken,
        headers?.ticketToken,
      );
    else if ((await liveConversation(user, token)).id !== conversation.id)
      throw new AppError(403, 'AUTH_FORBIDDEN', 'Không có quyền tải ảnh cho hội thoại.');
    return signConversationMedia(conversation.id, input);
  }
  const conversation = await liveConversation(user, token);
  return signConversationMedia(conversation.id, input);
}

function pendingSignatures(
  conversation: SupportConversation,
): { publicId: string; expiresAt: number }[] {
  const values = conversation.pendingMediaSignatures;
  if (!Array.isArray(values)) return [];
  return values.flatMap((v) =>
    v &&
    typeof v === 'object' &&
    !Array.isArray(v) &&
    typeof v.publicId === 'string' &&
    typeof v.expiresAt === 'number' &&
    v.expiresAt > Date.now()
      ? [{ publicId: v.publicId, expiresAt: v.expiresAt }]
      : [],
  );
}
async function signConversationMedia(id: string, input: z.infer<typeof mediaSignSchema>) {
  return prisma.$transaction(async (tx) => {
    await tx.$queryRaw`SELECT id FROM "SupportConversation" WHERE id = ${id}::uuid FOR UPDATE`;
    const conversation = await tx.supportConversation.findUniqueOrThrow({ where: { id } });
    if (conversation.status === 'CLOSED')
      throw new AppError(400, 'CONVERSATION_CLOSED', 'Hội thoại đã đóng.');
    const messages = await tx.supportMessage.findMany({
      where: { conversationId: id },
      select: { attachments: true },
    });
    const used = messages.reduce(
      (n, m) => n + (Array.isArray(m.attachments) ? m.attachments.length : 0),
      0,
    );
    const pending = pendingSignatures(conversation);
    if (used + pending.length >= (conversation.type === 'ORDER_TICKET' ? 10 : 15))
      throw new AppError(400, 'ATTACHMENT_LIMIT_REACHED', 'Đã đạt giới hạn tệp đính kèm.');
    const signature = signMediaUpload(`whispering/tickets/${id}`, input.mimeType, input.sizeBytes);
    pending.push({
      publicId: `${signature.params.folder}/${signature.params.public_id}`,
      expiresAt: Date.now() + 15 * 60_000,
    });
    await tx.supportConversation.update({
      where: { id },
      data: { pendingMediaSignatures: pending },
    });
    return signature;
  });
}
