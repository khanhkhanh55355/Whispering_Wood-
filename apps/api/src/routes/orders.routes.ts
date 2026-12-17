import { Router, type RequestHandler } from 'express';
import * as controller from '../controllers/orders.controller';
import * as schema from '../validators/orders.schema';
import { optionalAuth } from '../middlewares/auth.middleware';
import { requireRole } from '../middlewares/rbac.middleware';
import { asyncHandler, validate } from '../middlewares/validate.middleware';
import {
  lookupRateLimit,
  checkoutRateLimit,
  previewRateLimit,
  cancelRateLimit,
  voucherMissRateLimit,
} from '../middlewares/rateLimit.middleware';
import { turnstile } from '../middlewares/turnstile.middleware';
export const memberOrGuest: RequestHandler = (req, res, next) =>
  req.user ? requireRole('MEMBER')(req, res, next) : next();
export const ordersRouter = Router();
ordersRouter.use(optionalAuth, memberOrGuest);
ordersRouter.post(
  '/preview',
  previewRateLimit,
  voucherMissRateLimit,
  validate(schema.basketSchema),
  asyncHandler(controller.preview),
);
ordersRouter.post(
  '/lookup',
  lookupRateLimit,
  validate(schema.lookupSchema),
  asyncHandler(controller.lookup),
);
ordersRouter.post(
  '/',
  checkoutRateLimit,
  voucherMissRateLimit,
  turnstile('checkout', true),
  validate(schema.checkoutSchema),
  asyncHandler(controller.create),
);
ordersRouter.get(
  '/:orderCode',
  (req, res, next) => (!req.user ? lookupRateLimit(req, res, next) : next()),
  validate(schema.orderCodeParams, 'params'),
  asyncHandler(controller.detail),
);
ordersRouter.post(
  '/:orderCode/cancel',
  cancelRateLimit,
  validate(schema.orderCodeParams, 'params'),
  validate(schema.guestAccessSchema),
  (req, res, next) => (req.body.contact ? lookupRateLimit(req, res, next) : next()),
  asyncHandler(controller.cancel),
);
ordersRouter.post(
  '/:orderCode/claim-account',
  lookupRateLimit,
  validate(schema.orderCodeParams, 'params'),
  validate(schema.claimAccountSchema),
  asyncHandler(controller.claimAccount),
);
