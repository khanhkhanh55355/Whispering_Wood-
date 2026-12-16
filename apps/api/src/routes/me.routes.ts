import { Router } from 'express';
import * as controller from '../controllers/me.controller';
import * as schema from '../validators/auth.schema';
import { validate, asyncHandler } from '../middlewares/validate.middleware';
import { requireAuth } from '../middlewares/auth.middleware';
import { requireRole } from '../middlewares/rbac.middleware';
export const meRouter = Router();
meRouter.use(requireAuth);
meRouter.get('/', asyncHandler(controller.profile));
meRouter.patch(
  '/',
  requireRole('MEMBER', 'STAFF', 'ADMIN'),
  validate(schema.profileSchema),
  asyncHandler(controller.updateProfile),
);
meRouter.use(requireRole('MEMBER'));
meRouter.post(
  '/delete-account',
  validate(schema.deleteAccountSchema),
  asyncHandler(controller.deleteAccount),
);
meRouter.get('/addresses', asyncHandler(controller.addresses));
meRouter.post('/addresses', validate(schema.addressSchema), asyncHandler(controller.createAddress));
meRouter.patch(
  '/addresses/:id',
  validate(schema.idParams, 'params'),
  validate(schema.addressPatchSchema),
  asyncHandler(controller.editAddress),
);
meRouter.delete(
  '/addresses/:id',
  validate(schema.idParams, 'params'),
  asyncHandler(controller.removeAddress),
);
meRouter.get(
  '/orders',
  validate(schema.paginationSchema, 'query'),
  asyncHandler(controller.orders),
);
meRouter.get(
  '/points',
  validate(schema.paginationSchema, 'query'),
  asyncHandler(controller.points),
);
meRouter.get(
  '/wishlist',
  validate(schema.wishlistQuerySchema, 'query'),
  asyncHandler(controller.wishlist),
);
meRouter.post(
  '/wishlist',
  validate(schema.wishlistBodySchema),
  asyncHandler(controller.addWishlist),
);
meRouter.delete(
  '/wishlist/:id',
  validate(schema.idParams, 'params'),
  asyncHandler(controller.removeWishlist),
);
