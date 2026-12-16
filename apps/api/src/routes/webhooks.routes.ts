import { Router } from 'express';
import { verifySepayAuthorization } from '../integrations/sepay.adapter';
import { sepayWebhookSchema } from '../validators/orders.schema';
import { asyncHandler, validate } from '../middlewares/validate.middleware';
import { sepay } from '../controllers/webhooks.controller';
export const webhooksRouter = Router();
webhooksRouter.post(
  '/sepay',
  (req, _res, next) => {
    try {
      verifySepayAuthorization(req.get('authorization'));
      next();
    } catch (e) {
      next(e);
    }
  },
  validate(sepayWebhookSchema),
  asyncHandler(sepay),
);
