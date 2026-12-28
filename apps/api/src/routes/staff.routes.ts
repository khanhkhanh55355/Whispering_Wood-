import { Router } from 'express';
import { z } from 'zod';
import * as controller from '../controllers/staff.controller';
import * as support from '../controllers/support.controller';
import * as schema from '../validators/staff.schema';
import * as supportSchema from '../validators/support.schema';
import { idParams } from '../validators/auth.schema';
import { requireAuth } from '../middlewares/auth.middleware';
import { requireRole } from '../middlewares/rbac.middleware';
import { exportRateLimit } from '../middlewares/rateLimit.middleware';
import { validate, asyncHandler } from '../middlewares/validate.middleware';
export const staffRouter = Router();
staffRouter.use(requireAuth, requireRole('STAFF'));
const empty = z.object({}).strict();
staffRouter.get('/dashboard', asyncHandler(controller.dashboard));
staffRouter.get(
  '/orders',
  validate(schema.staffOrderQuery, 'query'),
  asyncHandler(controller.orders),
);
staffRouter.get(
  '/orders/export',
  exportRateLimit,
  validate(schema.staffOrderQuery, 'query'),
  asyncHandler(controller.exportOrders),
);
staffRouter.post(
  '/orders/bulk-confirm',
  validate(schema.bulkConfirmSchema),
  asyncHandler(controller.bulkConfirm),
);
staffRouter.get('/orders/:id', validate(idParams, 'params'), asyncHandler(controller.order));
staffRouter.post(
  '/orders/:id/confirm',
  validate(idParams, 'params'),
  validate(empty),
  asyncHandler(controller.confirm),
);
staffRouter.post(
  '/orders/:id/pack',
  validate(idParams, 'params'),
  validate(empty),
  asyncHandler(controller.pack),
);
staffRouter.post(
  '/orders/:id/tracking',
  validate(idParams, 'params'),
  validate(schema.trackingSchema),
  asyncHandler(controller.tracking),
);
staffRouter.post(
  '/orders/:id/dispatch',
  validate(idParams, 'params'),
  validate(empty),
  asyncHandler(controller.dispatch),
);
staffRouter.post(
  '/orders/:id/complete',
  validate(idParams, 'params'),
  validate(empty),
  asyncHandler(controller.complete),
);
staffRouter.patch(
  '/orders/:id/shipping-info',
  validate(idParams, 'params'),
  controller.allowFields([
    'customerName',
    'customerPhone',
    'province',
    'district',
    'ward',
    'street',
    'shippingMethod',
    'reason',
  ]),
  validate(schema.shippingInfoSchema),
  asyncHandler(controller.shippingInfo),
);
staffRouter.post(
  '/orders/:id/delay-eta',
  validate(idParams, 'params'),
  validate(schema.etaSchema),
  asyncHandler(controller.delayEta),
);
staffRouter.get(
  '/inventory/status',
  validate(schema.staffInventoryQuery, 'query'),
  asyncHandler(controller.inventory),
);
staffRouter.get(
  '/products',
  validate(schema.staffProductQuery, 'query'),
  asyncHandler(controller.products),
);
staffRouter.get('/products/:id', validate(idParams, 'params'), asyncHandler(controller.product));
staffRouter.get('/customers/:id', validate(idParams, 'params'), asyncHandler(controller.customer));
staffRouter.patch(
  '/customers/:id',
  validate(idParams, 'params'),
  controller.allowFields([
    'fullName',
    'phone',
    'birthday',
    'address',
    'addressId',
    'addressPatch',
    'reason',
  ]),
  validate(schema.customerPatchSchema),
  asyncHandler(controller.updateCustomer),
);
staffRouter.get(
  '/support/conversations',
  validate(supportSchema.inboxQuerySchema, 'query'),
  asyncHandler(support.inbox),
);
staffRouter.post(
  '/support/conversations',
  validate(supportSchema.messageSchema.extend({ conversationId: z.string().uuid() })),
  asyncHandler(support.reply),
);
staffRouter.patch(
  '/support/conversations',
  validate(
    z
      .object({
        conversationId: z.string().uuid(),
        status: z.enum(['OPEN', 'IN_PROGRESS', 'RESOLVED', 'CLOSED']).optional(),
        assignedStaffId: z.string().uuid().nullable().optional(),
      })
      .strict(),
  ),
  asyncHandler(support.updateConversation),
);
staffRouter.get(
  '/support/conversations/:id/messages',
  validate(idParams, 'params'),
  validate(supportSchema.messageQuerySchema, 'query'),
  asyncHandler(support.staffMessages),
);
staffRouter.get(
  '/support/conversations/:id/context',
  validate(idParams, 'params'),
  asyncHandler(support.conversationContext),
);
staffRouter.post(
  '/support/conversations/:id/messages',
  validate(idParams, 'params'),
  validate(supportSchema.messageSchema),
  asyncHandler(support.reply),
);
staffRouter.patch(
  '/support/conversations/:id',
  validate(idParams, 'params'),
  validate(supportSchema.conversationPatchSchema),
  asyncHandler(support.updateConversation),
);
