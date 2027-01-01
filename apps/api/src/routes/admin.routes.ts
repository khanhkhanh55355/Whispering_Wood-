import { Router } from 'express';
import * as controller from '../controllers/admin.controller';
import { raw } from 'express';
import { catalogPagination } from '../validators/catalog.schema';
import * as schema from '../validators/admin.schema';
import { idParams, paginationSchema } from '../validators/auth.schema';
import { validate, asyncHandler } from '../middlewares/validate.middleware';
import { requireAuth } from '../middlewares/auth.middleware';
import { requireRole } from '../middlewares/rbac.middleware';
import { exportRateLimit, mediaSignRateLimit } from '../middlewares/rateLimit.middleware';
import { requireStepUpTotp } from '../middlewares/stepUp.middleware';
import { manualMatchSchema, refundSchema } from '../validators/orders.schema';
export const adminRouter = Router();
adminRouter.use(requireAuth, requireRole('ADMIN'));
adminRouter.get(
  '/analytics',
  validate(schema.analyticsQuerySchema, 'query'),
  asyncHandler(controller.analytics),
);
adminRouter.get('/dashboard', asyncHandler(controller.dashboard));
adminRouter.get(
  '/orders',
  validate(schema.adminOrderQuery, 'query'),
  asyncHandler(controller.readOrders),
);
adminRouter.get(
  '/orders/export',
  exportRateLimit,
  validate(schema.adminOrderQuery, 'query'),
  asyncHandler(controller.exportOrders),
);
adminRouter.get('/orders/:id', validate(idParams, 'params'), asyncHandler(controller.readOrder));
adminRouter.post(
  '/media/sign',
  mediaSignRateLimit,
  validate(schema.adminMediaSignSchema),
  asyncHandler(controller.signMedia),
);
adminRouter.get(
  '/sepay/unmatched',
  validate(paginationSchema, 'query'),
  asyncHandler(controller.unmatchedPayments),
);
adminRouter.get(
  '/sepay/transactions',
  validate(schema.adminJournalQuery, 'query'),
  asyncHandler(controller.paymentJournal),
);
adminRouter.get(
  '/refunds',
  validate(schema.adminJournalQuery, 'query'),
  asyncHandler(controller.refundJournal),
);
adminRouter.get(
  '/orders/:id/finance',
  validate(idParams, 'params'),
  asyncHandler(controller.orderFinance),
);
adminRouter.post(
  '/sepay/unmatched',
  requireStepUpTotp,
  validate(manualMatchSchema),
  asyncHandler(controller.matchPayment),
);
adminRouter.post(
  '/orders/:id/refund',
  requireStepUpTotp,
  validate(idParams, 'params'),
  validate(refundSchema),
  asyncHandler(controller.refundOrder),
);
adminRouter.post(
  '/orders/:id/cancel',
  validate(idParams, 'params'),
  validate(schema.reasonSchema),
  asyncHandler(controller.cancelOrder),
);
for (const group of ['customers', 'staff']) {
  const sensitiveStaffGuard = group === 'staff' ? [requireStepUpTotp] : [];
  adminRouter.get(
    `/${group}`,
    validate(schema.adminAccountsQuery, 'query'),
    asyncHandler(controller.accounts),
  );
  adminRouter.get(`/${group}/:id`, validate(idParams, 'params'), asyncHandler(controller.account));
  adminRouter.post(
    `/${group}`,
    ...sensitiveStaffGuard,
    validate(schema.accountCreateSchema),
    asyncHandler(controller.createAccount),
  );
  adminRouter.patch(
    `/${group}/:id`,
    validate(idParams, 'params'),
    validate(schema.accountPatchSchema),
    asyncHandler(controller.changeAccount),
  );
  adminRouter.delete(
    `/${group}/:id`,
    ...sensitiveStaffGuard,
    validate(idParams, 'params'),
    validate(schema.reasonSchema),
    asyncHandler(controller.removeAccount),
  );
}
adminRouter.post(
  '/customers/:id/restore',
  validate(idParams, 'params'),
  validate(schema.reasonSchema),
  asyncHandler(controller.restoreAccount),
);
adminRouter.post(
  '/staff/:id/reset-totp',
  requireStepUpTotp,
  validate(idParams, 'params'),
  validate(schema.reasonSchema),
  asyncHandler(controller.resetStaffTotp),
);
adminRouter.get(
  '/products',
  validate(schema.adminProductsQuery, 'query'),
  asyncHandler(controller.listProducts),
);
adminRouter.post(
  '/products/bulk',
  validate(schema.bulkProductsSchema),
  asyncHandler(controller.bulkProducts),
);
adminRouter.post(
  '/products/:id/duplicate',
  validate(idParams, 'params'),
  asyncHandler(controller.duplicateProduct),
);
adminRouter.post(
  '/products',
  validate(schema.productCreateSchema),
  asyncHandler(controller.createProduct),
);
adminRouter.patch(
  '/products/:id',
  validate(idParams, 'params'),
  validate(schema.productPatchSchema),
  asyncHandler(controller.changeProduct),
);
adminRouter.delete(
  '/products/:id',
  validate(idParams, 'params'),
  asyncHandler(controller.deleteProduct),
);
adminRouter.post(
  '/products/:id/variants',
  validate(idParams, 'params'),
  validate(schema.variantCreateSchema),
  asyncHandler(controller.createVariant),
);
adminRouter.patch(
  '/products/:id/variants/:variantId',
  validate(schema.productVariantParams, 'params'),
  validate(schema.variantPatchSchema),
  asyncHandler(controller.changeVariant),
);
adminRouter.delete(
  '/products/:id/variants/:variantId',
  validate(schema.productVariantParams, 'params'),
  asyncHandler(controller.deleteVariant),
);
adminRouter.put(
  '/products/:id/translations/:locale',
  validate(schema.translationParams, 'params'),
  validate(schema.translationSchema),
  asyncHandler(controller.putTranslation),
);
adminRouter.delete(
  '/products/:id/translations/:locale',
  validate(schema.translationParams, 'params'),
  asyncHandler(controller.deleteTranslation),
);
adminRouter.put(
  '/products/:id/media',
  validate(idParams, 'params'),
  validate(schema.replaceMediaSchema),
  asyncHandler(controller.replaceMedia),
);
adminRouter.put(
  '/products/:id/tags',
  validate(idParams, 'params'),
  validate(schema.replaceTagsSchema),
  asyncHandler(controller.replaceTags),
);
adminRouter.post(
  '/combos',
  validate(schema.comboCreateSchema),
  asyncHandler(controller.createCombo),
);
adminRouter.patch(
  '/combos/:id',
  validate(idParams, 'params'),
  validate(schema.comboPatchSchema),
  asyncHandler(controller.changeCombo),
);
adminRouter.delete(
  '/combos/:id',
  validate(idParams, 'params'),
  asyncHandler(controller.deleteCombo),
);
adminRouter.post(
  '/vouchers',
  validate(schema.voucherCreateSchema),
  asyncHandler(controller.createVoucher),
);
adminRouter.patch(
  '/vouchers/:id',
  validate(idParams, 'params'),
  validate(schema.voucherPatchSchema),
  asyncHandler(controller.changeVoucher),
);
adminRouter.delete(
  '/vouchers/:id',
  validate(idParams, 'params'),
  asyncHandler(controller.deleteVoucher),
);
adminRouter.post('/banners', validate(schema.bannerSchema), asyncHandler(controller.createBanner));
adminRouter.patch(
  '/banners/:id',
  validate(idParams, 'params'),
  validate(schema.bannerPatchSchema),
  asyncHandler(controller.changeBanner),
);
adminRouter.delete(
  '/banners/:id',
  validate(idParams, 'params'),
  asyncHandler(controller.deleteBanner),
);
adminRouter.post(
  '/certificates',
  validate(schema.certificateSchema),
  asyncHandler(controller.createCertificate),
);
adminRouter.patch(
  '/certificates/:id',
  validate(idParams, 'params'),
  validate(schema.certificatePatchSchema),
  asyncHandler(controller.changeCertificate),
);
adminRouter.delete(
  '/certificates/:id',
  validate(idParams, 'params'),
  asyncHandler(controller.deleteCertificate),
);
adminRouter.post('/tags', validate(schema.tagSchema), asyncHandler(controller.createTag));
adminRouter.patch(
  '/tags/:id',
  validate(idParams, 'params'),
  validate(schema.tagPatchSchema),
  asyncHandler(controller.changeTag),
);
adminRouter.delete('/tags/:id', validate(idParams, 'params'), asyncHandler(controller.deleteTag));
adminRouter.post(
  '/categories',
  validate(schema.categorySchema),
  asyncHandler(controller.createCategory),
);
adminRouter.patch(
  '/categories/:id',
  validate(idParams, 'params'),
  validate(schema.categoryPatchSchema),
  asyncHandler(controller.changeCategory),
);
adminRouter.delete(
  '/categories/:id',
  validate(idParams, 'params'),
  asyncHandler(controller.deleteCategory),
);
adminRouter.put(
  '/policies/:slug',
  validate(schema.policySlugParams, 'params'),
  validate(schema.policySchema),
  asyncHandler(controller.savePolicy),
);
adminRouter.delete(
  '/policies/:id',
  validate(idParams, 'params'),
  asyncHandler(controller.deletePolicy),
);
adminRouter.get(
  '/posts',
  validate(schema.adminPostsQuery, 'query'),
  asyncHandler(controller.posts),
);
adminRouter.get('/posts/:id', validate(idParams, 'params'), asyncHandler(controller.post));
adminRouter.post('/posts', validate(schema.postCreateSchema), asyncHandler(controller.createPost));
adminRouter.patch(
  '/posts/:id',
  validate(idParams, 'params'),
  validate(schema.postPatchSchema),
  asyncHandler(controller.changePost),
);
adminRouter.delete('/posts/:id', validate(idParams, 'params'), asyncHandler(controller.deletePost));
adminRouter.get(
  '/reviews',
  validate(schema.adminReviewsQuery, 'query'),
  asyncHandler(controller.listReviews),
);
adminRouter.patch(
  '/reviews/:id',
  validate(idParams, 'params'),
  validate(schema.reviewModerationSchema),
  asyncHandler(controller.moderateReview),
);
adminRouter.delete(
  '/reviews/:id',
  validate(idParams, 'params'),
  asyncHandler(controller.deleteReview),
);
adminRouter.put(
  '/settings',
  requireStepUpTotp,
  validate(schema.settingsSchema),
  asyncHandler(controller.saveSettings),
);
adminRouter.get(
  '/inventory',
  validate(schema.adminInventoryQuery, 'query'),
  asyncHandler(controller.listInventory),
);
adminRouter.post(
  '/inventory/adjust',
  validate(schema.inventoryAdjustSchema),
  asyncHandler(controller.adjustInventory),
);
for (const resource of [
  'products',
  'combos',
  'vouchers',
  'banners',
  'certificates',
  'tags',
  'categories',
  'policies',
  'reviews',
] as const) {
  if (resource !== 'products' && resource !== 'reviews') {
    adminRouter.get(
      `/${resource}`,
      validate(catalogPagination, 'query'),
      asyncHandler(controller.listCatalog(resource)),
    );
  }
  adminRouter.get(
    `/${resource}/:id`,
    validate(idParams, 'params'),
    asyncHandler(controller.getCatalog(resource)),
  );
}
adminRouter.get('/settings', asyncHandler(controller.settings));
adminRouter.get(
  '/audit-logs',
  validate(schema.adminAuditLogsQuery, 'query'),
  asyncHandler(controller.auditLogs),
);
adminRouter.post(
  '/inventory/import-excel',
  validate(schema.importQuerySchema, 'query'),
  raw({
    type: [
      'text/csv',
      'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
      'application/octet-stream',
    ],
    limit: '5mb',
  }),
  asyncHandler(controller.importExcel),
);
adminRouter.get(
  '/inventory/export-excel',
  exportRateLimit,
  validate(schema.exportQuerySchema, 'query'),
  asyncHandler(controller.exportExcel),
);

adminRouter.get('/studios', validate(catalogPagination, 'query'), asyncHandler(controller.studios));
adminRouter.get('/studios/:id', validate(idParams, 'params'), asyncHandler(controller.studio));
adminRouter.post('/studios', validate(schema.studioSchema), asyncHandler(controller.createStudio));
adminRouter.patch(
  '/studios/:id',
  validate(idParams, 'params'),
  validate(schema.studioPatchSchema),
  asyncHandler(controller.changeStudio),
);
adminRouter.delete('/studios/:id', asyncHandler(controller.deleteStudio));
