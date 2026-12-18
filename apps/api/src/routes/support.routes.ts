import { Router, type RequestHandler } from 'express';
import * as controller from '../controllers/support.controller';
import * as schema from '../validators/support.schema';
import { optionalAuth } from '../middlewares/auth.middleware';
import { turnstile } from '../middlewares/turnstile.middleware';
import { validate, asyncHandler } from '../middlewares/validate.middleware';
import {
  chatRateLimit,
  supportSessionRateLimit,
  supportTicketRateLimit,
  mediaSignRateLimit,
  lookupRateLimit,
} from '../middlewares/rateLimit.middleware';
const contactLookupLimit: RequestHandler = (req, res, next) =>
  req.body?.contact ? lookupRateLimit(req, res, next) : next();
export const supportRouter = Router();
supportRouter.use(optionalAuth);
supportRouter.post(
  '/live-chat/session',
  supportSessionRateLimit,
  turnstile('live_chat'),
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
