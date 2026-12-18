import jwt from 'jsonwebtoken';
import type { Order, SupportConversation } from '@prisma/client';
import { env } from '../config/env';
type TokenOrder = Pick<Order, 'id' | 'createdAt'>;
type TokenTicket = Pick<SupportConversation, 'id' | 'ticketCode' | 'orderId'>;
const absoluteExpiry = (order: TokenOrder) => Math.floor(order.createdAt.getTime() / 1000) + 86400;
export function guestOrderToken(order: TokenOrder) {
  const maxExp = absoluteExpiry(order);
  const remaining = maxExp - Math.floor(Date.now() / 1000);
  if (remaining <= 0) return null;
  return jwt.sign({ maxExp }, env.JWT_ACCESS_SECRET, {
    subject: order.id,
    audience: 'guest-order',
    algorithm: 'HS256',
    expiresIn: Math.min(3600, remaining),
  });
}
export function validGuestOrderToken(order: TokenOrder, token?: string) {
  if (!token) return false;
  try {
    const claims = jwt.verify(token, env.JWT_ACCESS_SECRET, {
      algorithms: ['HS256'],
      audience: 'guest-order',
    });
    if (typeof claims === 'string' || claims.sub !== order.id) return false;
    // Existing tokens without maxExp remain bounded by the order's creation time.
    const maxExp = claims.maxExp ?? absoluteExpiry(order);
    return (
      Number.isSafeInteger(maxExp) && Math.min(maxExp, absoluteExpiry(order)) > Date.now() / 1000
    );
  } catch {
    return false;
  }
}
export function guestTicketToken(ticket: TokenTicket) {
  if (!ticket.ticketCode || !ticket.orderId) return null;
  return jwt.sign(
    { ticketCode: ticket.ticketCode, orderId: ticket.orderId },
    env.JWT_ACCESS_SECRET,
    {
      subject: `ticket:${ticket.id}`,
      audience: 'guest-ticket',
      algorithm: 'HS256',
      expiresIn: 3600,
    },
  );
}
export function validGuestTicketToken(ticket: TokenTicket, token?: string) {
  if (!token || !ticket.ticketCode || !ticket.orderId) return false;
  try {
    const claims = jwt.verify(token, env.JWT_ACCESS_SECRET, {
      algorithms: ['HS256'],
      audience: 'guest-ticket',
    });
    if (typeof claims === 'string') return false;
    return (
      claims.sub === `ticket:${ticket.id}` &&
      claims.ticketCode === ticket.ticketCode &&
      claims.orderId === ticket.orderId
    );
  } catch {
    return false;
  }
}
