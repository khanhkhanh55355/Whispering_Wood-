import type { Request, Response, NextFunction } from 'express';
import * as service from '../services/support.service';
import { inboxQuerySchema, messageQuerySchema } from '../validators/support.schema';
const token = (req: Request) => req.get('x-guest-chat-token');
const orderToken = (req: Request) => req.get('x-guest-order-token');
const ticketToken = (req: Request) => req.get('x-guest-ticket-token');
export async function session(req: Request, res: Response) {
  res
    .status(201)
    .json({ success: true, data: await service.openSession(req.body, req.user, token(req)) });
}
export async function validateChat(req: Request, _res: Response, next: NextFunction) {
  await service.validateChatAccess(req.user, token(req));
  next();
}
export async function liveMessages(req: Request, res: Response) {
  res.json({
    success: true,
    data: await service.liveMessages(messageQuerySchema.parse(req.query), req.user, token(req)),
  });
}
export async function sendLiveMessage(req: Request, res: Response) {
  res
    .status(201)
    .json({ success: true, data: await service.sendLiveMessage(req.body, req.user, token(req)) });
}
export async function createTicket(req: Request, res: Response) {
  res.status(201).json({
    success: true,
    data: await service.createTicket(req.body, req.user, orderToken(req)),
  });
}
export async function ticketAccess(req: Request, res: Response) {
  res.json({
    success: true,
    data: await service.issueGuestTicketToken(
      String(req.params.ticketCode),
      req.body,
      req.user,
      orderToken(req),
    ),
  });
}
export async function ticketMessages(req: Request, res: Response) {
  res.json({
    success: true,
    data: await service.ticketMessages(
      String(req.params.ticketCode),
      messageQuerySchema.parse(req.query),
      req.user,
      { orderToken: orderToken(req), ticketToken: ticketToken(req) },
    ),
  });
}
export async function sendTicketMessage(req: Request, res: Response) {
  res.status(201).json({
    success: true,
    data: await service.sendTicketMessage(String(req.params.ticketCode), req.body, req.user, {
      orderToken: orderToken(req),
      ticketToken: ticketToken(req),
    }),
  });
}
export async function mediaSign(req: Request, res: Response) {
  res.json({
    success: true,
    data: await service.mediaSignature(req.body, req.user, token(req), {
      orderToken: orderToken(req),
      ticketToken: ticketToken(req),
    }),
  });
}
export async function inbox(req: Request, res: Response) {
  res.json({ success: true, ...(await service.inbox(inboxQuerySchema.parse(req.query))) });
}
export async function staffMessages(req: Request, res: Response) {
  res.json({
    success: true,
    data: await service.staffMessages(String(req.params.id), messageQuerySchema.parse(req.query)),
  });
}
export async function conversationContext(req: Request, res: Response) {
  res.json({ success: true, data: await service.conversationContext(String(req.params.id)) });
}
export async function reply(req: Request, res: Response) {
  res.status(201).json({
    success: true,
    data: await service.reply(
      String(req.params.id ?? req.body.conversationId),
      req.body,
      req.user!,
    ),
  });
}
export async function updateConversation(req: Request, res: Response) {
  const { conversationId, ...input } = req.body;
  res.json({
    success: true,
    data: await service.updateConversation(
      String(req.params.id ?? conversationId),
      input,
      req.user!,
    ),
  });
}
