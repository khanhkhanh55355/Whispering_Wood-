import { Router } from 'express';
import * as controller from '../controllers/cart.controller';
import * as schema from '../validators/orders.schema';
import { optionalAuth, requireAuth } from '../middlewares/auth.middleware';
import { requireRole } from '../middlewares/rbac.middleware';
import { asyncHandler, validate } from '../middlewares/validate.middleware';
import { memberOrGuest } from './orders.routes';
import { previewRateLimit, voucherMissRateLimit } from '../middlewares/rateLimit.middleware';
export const cartRouter = Router();
cartRouter.post(
  '/validate',
  optionalAuth,
  memberOrGuest,
  previewRateLimit,
  voucherMissRateLimit,
  validate(schema.basketSchema),
  asyncHandler(controller.validateCart),
);
cartRouter.use(requireAuth, requireRole('MEMBER'));
cartRouter.get('/', asyncHandler(controller.read));
cartRouter.post('/', validate(schema.cartWriteSchema), asyncHandler(controller.write));
cartRouter.patch('/', validate(schema.cartPatchSchema), asyncHandler(controller.patch));
cartRouter.delete('/', validate(schema.cartDeleteSchema), asyncHandler(controller.remove));
