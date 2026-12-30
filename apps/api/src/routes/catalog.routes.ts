import { publicCatalogCacheControl } from '../lib/cache';
import { Router } from 'express';
import { turnstile } from '../middlewares/turnstile.middleware';
import * as controller from '../controllers/catalog.controller';
import * as schema from '../validators/catalog.schema';
import { idParams } from '../validators/auth.schema';
import { requireAuth, optionalAuth } from '../middlewares/auth.middleware';
import { requireRole } from '../middlewares/rbac.middleware';
import { lookupRateLimit, reviewRateLimit } from '../middlewares/rateLimit.middleware';
import { asyncHandler, validate } from '../middlewares/validate.middleware';
export const catalogRouter = Router();
catalogRouter.use(
  ['/store/config', '/certificates', '/policies', '/posts', '/products', '/combos'],
  (req, res, next) => {
    const json = res.json.bind(res);
    res.json = (body) => {
      if (req.method === 'GET' && res.statusCode === 200 && body?.success)
        res.set('Cache-Control', publicCatalogCacheControl);
      return json(body);
    };
    next();
  },
);
catalogRouter.get('/store/config', asyncHandler(controller.config));
catalogRouter.get(
  '/certificates',
  validate(schema.certificatesQuery, 'query'),
  asyncHandler(controller.certificates),
);
catalogRouter.get(
  '/policies/:slug',
  validate(schema.slugParams, 'params'),
  validate(schema.localeQuery, 'query'),
  asyncHandler(controller.policy),
);
catalogRouter.get('/posts', validate(schema.postsQuery, 'query'), asyncHandler(controller.posts));
catalogRouter.get(
  '/posts/:slug',
  validate(schema.slugParams, 'params'),
  validate(schema.localeQuery, 'query'),
  asyncHandler(controller.post),
);
catalogRouter.get(
  '/products',
  validate(schema.catalogQuery, 'query'),
  asyncHandler(controller.products),
);
catalogRouter.get(
  '/products/:slug',
  validate(schema.slugParams, 'params'),
  validate(schema.productDetailQuery, 'query'),
  asyncHandler(controller.product),
);
catalogRouter.post(
  '/products/variants/:variantId/back-in-stock',
  lookupRateLimit,
  optionalAuth,
  turnstile('back_in_stock', true),
  validate(schema.variantIdParams, 'params'),
  validate(schema.backInStockSchema),
  asyncHandler(controller.subscribeBackInStock),
);
catalogRouter.get(
  '/combos',
  validate(schema.catalogPagination, 'query'),
  asyncHandler(controller.combos),
);
catalogRouter.get(
  '/combos/:slug',
  validate(schema.slugParams, 'params'),
  asyncHandler(controller.combo),
);
catalogRouter.post(
  '/products/:id/reviews',
  reviewRateLimit,
  requireAuth,
  requireRole('MEMBER'),
  validate(idParams, 'params'),
  validate(schema.reviewSchema),
  asyncHandler(controller.review),
);
