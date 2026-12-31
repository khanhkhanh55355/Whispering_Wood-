import { Router, type RequestHandler } from 'express';
import * as controller from '../controllers/support.controller';
import * as schema from '../validators/support.schema';
import { hasActiveGuestLiveChat } from '../services/support.service';
import { verifyTurnstile } from '../integrations/turnstile.adapter';
import { AppError } from '../lib/errors';
import { optionalAuth } from '../middlewares/auth.middleware';
import { validate, asyncHandler } from '../middlewares/validate.middleware';
import {
  chatRateLimit,
  supportSessionRateLimit,
  supportTicketRateLimit,
  mediaSignRateLimit,
  lookupRateLimit,
  requestClientIp,
} from '../middlewares/rateLimit.middleware';
const contactLookupLimit: RequestHandler = (req, res, next) =>
  req.body?.contact ? lookupRateLimit(req, res, next) : next();
const liveChatSessionTurnstile: RequestHandler = asyncHandler(async (req, res, next) => {
  if (req.user) return next();
  const guestToken = req.get('x-guest-chat-token');
  if (guestToken) {
    if (await hasActiveGuestLiveChat(guestToken)) return next();
    throw new AppError(401, 'CHAT_SESSION_INVALID', 'Phiên chat không hợp lệ.');
  }
  await verifyTurnstile(req.get('x-turnstile-token'), requestClientIp(req), 'live_chat');
  res.locals.turnstileVerified = { ...res.locals.turnstileVerified, live_chat: true };
  next();
});
export const supportRouter = Router();
supportRouter.use(optionalAuth);
supportRouter.post(
  '/live-chat/session',
  supportSessionRateLimit,
  liveChatSessionTurnstile,
  validate(schema.sessionSchema),
  asyncHandler(controller.session),
);
supportRouter.get(
  '/live-chat/messages',
  validate(schema.messageQuerySchema, 'query'),
  asyncHandler(controller.liveMessages),
);
supportRouter.post(
  '/live-chat/messages',
  asyncHandler(controller.validateChat),
  chatRateLimit,
  validate(schema.messageSchema),
  asyncHandler(controller.sendLiveMessage),
);
supportRouter.post(
  '/tickets',
  contactLookupLimit,
  supportTicketRateLimit,
  validate(schema.ticketSchema),
  asyncHandler(controller.createTicket),
);
supportRouter.post(
  '/tickets/:ticketCode/access',
  lookupRateLimit,
  validate(schema.ticketCodeParams, 'params'),
  validate(schema.ticketAccessSchema),
  asyncHandler(controller.ticketAccess),
);
supportRouter.get(
  '/tickets/:ticketCode/messages',
  validate(schema.ticketCodeParams, 'params'),
  validate(schema.messageQuerySchema, 'query'),
  asyncHandler(controller.ticketMessages),
);
supportRouter.post(
  '/tickets/:ticketCode/messages',
  chatRateLimit,
  contactLookupLimit,
  validate(schema.ticketCodeParams, 'params'),
  validate(schema.ticketMessageSchema),
  asyncHandler(controller.sendTicketMessage),
);
supportRouter.post(
  '/media/sign',
  contactLookupLimit,
  mediaSignRateLimit,
  validate(schema.mediaSignSchema),
  asyncHandler(controller.mediaSign),
);
