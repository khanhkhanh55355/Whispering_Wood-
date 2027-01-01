import type { Request, Response } from 'express';
import * as service from '../services/admin.service';
import { analytics as readAnalytics } from '../services/analytics.service';
import {
  analyticsQuerySchema,
  adminOrderQuery,
  adminAccountsQuery,
  adminAuditLogsQuery,
  adminJournalQuery,
  adminReviewsQuery,
  adminPostsQuery,
  adminProductsQuery,
  adminInventoryQuery,
  exportQuerySchema,
} from '../validators/admin.schema';
export async function analytics(req: Request, res: Response) {
  res.json({ success: true, data: await readAnalytics(analyticsQuerySchema.parse(req.query)) });
}
import { paginationSchema } from '../validators/auth.schema';
import { catalogPagination } from '../validators/catalog.schema';
import * as inventory from '../services/inventory.service';
import * as payments from '../services/sepay.service';
import { prisma } from '../lib/prisma';
export async function dashboard(_req: Request, res: Response) {
  res.json({ success: true, data: await service.dashboard() });
}
export async function readOrders(req: Request, res: Response) {
  res.json({ success: true, ...(await service.readOrders(adminOrderQuery.parse(req.query))) });
}
export async function exportOrders(req: Request, res: Response) {
  const query = adminOrderQuery.parse(req.query);
  const buffer = await service.exportOrdersCsv(query);
  await prisma.auditLog.create({
    data: {
      actorId: req.user!.id,
      actorRole: req.user!.role,
      action: 'ORDERS_EXPORTED',
      entityType: 'Order',
      entityId: 'export',
      afterJson: JSON.parse(JSON.stringify(query)),
    },
  });
  res.set('Content-Type', 'text/csv; charset=utf-8');
  res.set('Content-Disposition', 'attachment; filename="whispering-orders.csv"');
  res.send(buffer);
}
export async function readOrder(req: Request, res: Response) {
  res.json({ success: true, data: await service.readOrder(String(req.params.id)) });
}
export async function signMedia(req: Request, res: Response) {
  res.json({ success: true, data: await service.signAdminMedia(req.body) });
}
export async function unmatchedPayments(req: Request, res: Response) {
  const q = paginationSchema.parse(req.query);
  res.json({ success: true, ...(await payments.listUnmatched(q.page, q.limit)) });
}
export async function paymentJournal(req: Request, res: Response) {
  const q = adminJournalQuery.parse(req.query);
  res.json({ success: true, ...(await payments.paymentJournal(q)) });
}
export async function refundJournal(req: Request, res: Response) {
  const q = adminJournalQuery.parse(req.query);
  res.json({ success: true, ...(await payments.refundJournal(q)) });
}
export async function orderFinance(req: Request, res: Response) {
  res.json({ success: true, data: await payments.orderFinance(String(req.params.id)) });
}
export async function matchPayment(req: Request, res: Response) {
  res.json({
    success: true,
    data: await payments.matchUnmatched(
      req.user!,
      req.body.unmatchedPaymentIds ?? req.body.unmatchedPaymentId,
      req.body.orderCode,
      req.body.reason,
    ),
  });
}
export async function refundOrder(req: Request, res: Response) {
  res.json({
    success: true,
    data: await payments.refundOrder(
      req.user!,
      String(req.params.id),
      req.body.amount,
      req.body.refundReferenceId,
      req.body.reason,
      req.body.restoreVoucher,
    ),
  });
}
export async function cancelOrder(req: Request, res: Response) {
  res.json({
    success: true,
    data: await payments.cancelByAdmin(req.user!, String(req.params.id), req.body.reason),
  });
}
const group = (req: Request) =>
  req.path.startsWith('/customers') ? ('customers' as const) : ('staff' as const);
export async function accounts(req: Request, res: Response) {
  const q = adminAccountsQuery.parse(req.query);
  res.json({ success: true, ...(await service.listAccounts(group(req), q)) });
}
export async function account(req: Request, res: Response) {
  res.json({ success: true, data: await service.getAccount(group(req), String(req.params.id)) });
}
export async function createAccount(req: Request, res: Response) {
  res
    .status(201)
    .json({ success: true, data: await service.createAccount(req.user!, group(req), req.body) });
}
export async function changeAccount(req: Request, res: Response) {
  res.json({
    success: true,
    data: await service.changeAccount(req.user!, group(req), String(req.params.id), req.body),
  });
}
export async function removeAccount(req: Request, res: Response) {
  res.json({
    success: true,
    data: await service.changeAccount(req.user!, group(req), String(req.params.id), req.body, true),
  });
}
export async function restoreAccount(req: Request, res: Response) {
  res.json({
    success: true,
    data: await service.restoreAccount(req.user!, String(req.params.id), req.body.reason),
  });
}
export async function resetStaffTotp(req: Request, res: Response) {
  res.json({
    success: true,
    data: await service.resetStaffTotp(req.user!, String(req.params.id), req.body.reason),
  });
}
export async function listProducts(req: Request, res: Response) {
  const q = adminProductsQuery.parse(req.query);
  res.json({ success: true, ...(await service.listAdminProducts(q)) });
}
export async function bulkProducts(req: Request, res: Response) {
  res.status(200).json({
    success: true,
    data: await service.bulkUpdateProducts(req.user!, req.body),
  });
}
export async function duplicateProduct(req: Request, res: Response) {
  res.status(201).json({
    success: true,
    data: await service.duplicateProduct(req.user!, String(req.params.id)),
  });
}
export async function listInventory(req: Request, res: Response) {
  const q = adminInventoryQuery.parse(req.query);
  res.json({ success: true, ...(await service.listAdminInventory(q)) });
}
export async function createProduct(req: Request, res: Response) {
  res.status(201).json({ success: true, data: await service.createProduct(req.user!, req.body) });
}
export async function changeProduct(req: Request, res: Response) {
  res.status(200).json({
    success: true,
    data: await service.changeProduct(req.user!, String(req.params.id), req.body),
  });
}
export async function deleteProduct(req: Request, res: Response) {
  res
    .status(200)
    .json({ success: true, data: await service.deleteProduct(req.user!, String(req.params.id)) });
}
export async function createVariant(req: Request, res: Response) {
  res.status(201).json({
    success: true,
    data: await service.createVariant(req.user!, String(req.params.id), req.body),
  });
}
export async function changeVariant(req: Request, res: Response) {
  res.status(200).json({
    success: true,
    data: await service.changeVariant(
      req.user!,
      String(req.params.id),
      String(req.params.variantId),
      req.body,
    ),
  });
}
export async function deleteVariant(req: Request, res: Response) {
  res.status(200).json({
    success: true,
    data: await service.deleteVariant(
      req.user!,
      String(req.params.id),
      String(req.params.variantId),
    ),
  });
}
export async function putTranslation(req: Request, res: Response) {
  res.status(200).json({
    success: true,
    data: await service.putTranslation(
      req.user!,
      String(req.params.id),
      req.params.locale as 'vi' | 'en',
      req.body,
    ),
  });
}
export async function deleteTranslation(req: Request, res: Response) {
  res.status(200).json({
    success: true,
    data: await service.deleteTranslation(
      req.user!,
      String(req.params.id),
      req.params.locale as 'vi' | 'en',
    ),
  });
}
export async function replaceMedia(req: Request, res: Response) {
  res.status(200).json({
    success: true,
    data: await service.replaceProductMedia(req.user!, String(req.params.id), req.body.media),
  });
}
export async function replaceTags(req: Request, res: Response) {
  res.status(200).json({
    success: true,
    data: await service.replaceProductTags(req.user!, String(req.params.id), req.body.tagIds),
  });
}
export async function createCombo(req: Request, res: Response) {
  res.status(201).json({ success: true, data: await service.createCombo(req.user!, req.body) });
}
export async function changeCombo(req: Request, res: Response) {
  res.status(200).json({
    success: true,
    data: await service.changeCombo(req.user!, String(req.params.id), req.body),
  });
}
export async function deleteCombo(req: Request, res: Response) {
  res
    .status(200)
    .json({ success: true, data: await service.deleteCombo(req.user!, String(req.params.id)) });
}
export async function createVoucher(req: Request, res: Response) {
  res.status(201).json({ success: true, data: await service.createVoucher(req.user!, req.body) });
}
export async function changeVoucher(req: Request, res: Response) {
  res.status(200).json({
    success: true,
    data: await service.changeVoucher(req.user!, String(req.params.id), req.body),
  });
}
export async function deleteVoucher(req: Request, res: Response) {
  res
    .status(200)
    .json({ success: true, data: await service.deleteVoucher(req.user!, String(req.params.id)) });
}
export async function createBanner(req: Request, res: Response) {
  res.status(201).json({ success: true, data: await service.saveBanner(req.user!, req.body) });
}
export async function changeBanner(req: Request, res: Response) {
  res.status(200).json({
    success: true,
    data: await service.saveBanner(req.user!, req.body, String(req.params.id)),
  });
}
export async function deleteBanner(req: Request, res: Response) {
  res
    .status(200)
    .json({ success: true, data: await service.deleteBanner(req.user!, String(req.params.id)) });
}
export async function createCertificate(req: Request, res: Response) {
  res.status(201).json({ success: true, data: await service.saveCertificate(req.user!, req.body) });
}
export async function changeCertificate(req: Request, res: Response) {
  res.status(200).json({
    success: true,
    data: await service.saveCertificate(req.user!, req.body, String(req.params.id)),
  });
}
export async function deleteCertificate(req: Request, res: Response) {
  res.status(200).json({
    success: true,
    data: await service.deleteCertificate(req.user!, String(req.params.id)),
  });
}
export async function createTag(req: Request, res: Response) {
  res.status(201).json({ success: true, data: await service.saveTag(req.user!, req.body) });
}
export async function changeTag(req: Request, res: Response) {
  res.status(200).json({
    success: true,
    data: await service.saveTag(req.user!, req.body, String(req.params.id)),
  });
}
export async function deleteTag(req: Request, res: Response) {
  res
    .status(200)
    .json({ success: true, data: await service.deleteTag(req.user!, String(req.params.id)) });
}
export async function createCategory(req: Request, res: Response) {
  res.status(201).json({ success: true, data: await service.createCategory(req.user!, req.body) });
}
export async function changeCategory(req: Request, res: Response) {
  res.status(200).json({
    success: true,
    data: await service.changeCategory(req.user!, String(req.params.id), req.body),
  });
}
export async function savePolicy(req: Request, res: Response) {
  res.status(200).json({
    success: true,
    data: await service.savePolicy(req.user!, String(req.params.slug), req.body),
  });
}
export async function deletePolicy(req: Request, res: Response) {
  res
    .status(200)
    .json({ success: true, data: await service.deletePolicy(req.user!, String(req.params.id)) });
}
export async function posts(req: Request, res: Response) {
  const q = adminPostsQuery.parse(req.query);
  res.json({ success: true, ...(await service.listAdminPosts(q)) });
}
export async function post(req: Request, res: Response) {
  res.json({ success: true, data: await service.getAdminPost(String(req.params.id)) });
}
export async function createPost(req: Request, res: Response) {
  res.status(201).json({ success: true, data: await service.createPost(req.user!, req.body) });
}
export async function changePost(req: Request, res: Response) {
  res.status(200).json({
    success: true,
    data: await service.updatePost(req.user!, String(req.params.id), req.body),
  });
}
export async function deletePost(req: Request, res: Response) {
  res
    .status(200)
    .json({ success: true, data: await service.deletePost(req.user!, String(req.params.id)) });
}
export async function saveSettings(req: Request, res: Response) {
  res.status(200).json({ success: true, data: await service.saveSettings(req.user!, req.body) });
}
export async function listReviews(req: Request, res: Response) {
  const q = adminReviewsQuery.parse(req.query);
  res.json({ success: true, ...(await service.listAdminReviews(q)) });
}
export async function moderateReview(req: Request, res: Response) {
  res.status(200).json({
    success: true,
    data: await service.moderateReview(req.user!, String(req.params.id), req.body.isVisible),
  });
}
export async function deleteReview(req: Request, res: Response) {
  res
    .status(200)
    .json({ success: true, data: await service.deleteReview(req.user!, String(req.params.id)) });
}
export async function adjustInventory(req: Request, res: Response) {
  res.status(200).json({
    success: true,
    data: await inventory.adjustInventory(
      req.user!,
      req.body.variantId,
      req.body.delta,
      req.body.reason,
    ),
  });
}
export const listCatalog =
  (resource: service.CatalogResource) => async (req: Request, res: Response) => {
    const q = catalogPagination.parse(req.query);
    res.json({ success: true, ...(await service.listCatalogResource(resource, q.page, q.limit)) });
  };
export const getCatalog =
  (resource: service.CatalogResource) => async (req: Request, res: Response) => {
    res.json({
      success: true,
      data: await service.getCatalogResource(resource, String(req.params.id)),
    });
  };
export async function deleteCategory(_req: Request, res: Response) {
  res.json({ success: true, data: await service.deleteCategory() });
}
export async function settings(_req: Request, res: Response) {
  res.json({ success: true, data: await service.getSettings() });
}
export async function auditLogs(req: Request, res: Response) {
  const q = adminAuditLogsQuery.parse(req.query);
  res.json({ success: true, ...(await service.listAuditLogs(q)) });
}
export async function importExcel(req: Request, res: Response) {
  const { dryRun, dryRunSnapshotHash } = req.query as unknown as {
    dryRun: boolean;
    dryRunSnapshotHash?: string;
  };
  const format = req.is('text/csv') ? 'csv' : 'xlsx';
  res.json({
    success: true,
    data: await inventory.importInventory(
      req.user!,
      Buffer.isBuffer(req.body) ? req.body : Buffer.alloc(0),
      format,
      dryRun,
      dryRunSnapshotHash,
    ),
  });
}
export async function exportExcel(req: Request, res: Response) {
  const { format, template, productIds } = exportQuerySchema.parse(req.query);
  const buffer = await inventory.exportInventory(format, { template, productIds });
  await prisma.auditLog.create({
    data: {
      actorId: req.user!.id,
      actorRole: req.user!.role,
      action: 'INVENTORY_EXPORTED',
      entityType: 'Inventory',
      entityId: template ? 'template' : 'export',
      afterJson: { format, template: Boolean(template), productIdsCount: productIds?.length ?? 0 },
    },
  });
  res.set(
    'Content-Type',
    format === 'csv'
      ? 'text/csv; charset=utf-8'
      : 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  );
  const filename = template
    ? `whispering-inventory-template.${format}`
    : `whispering-inventory.${format}`;
  res.set('Content-Disposition', `attachment; filename="${filename}"`);
  res.send(buffer);
}

export async function studios(req: Request, res: Response) {
  const q = catalogPagination.parse(req.query);
  res.json({ success: true, ...(await service.listStudios(q.page, q.limit)) });
}
export async function studio(req: Request, res: Response) {
  res.json({ success: true, data: await service.getStudio(String(req.params.id)) });
}
export async function createStudio(req: Request, res: Response) {
  res.status(201).json({ success: true, data: await service.createStudio(req.user!, req.body) });
}
export async function changeStudio(req: Request, res: Response) {
  res.json({
    success: true,
    data: await service.changeStudio(req.user!, String(req.params.id), req.body),
  });
}
export async function deleteStudio(_req: Request, res: Response) {
  res.json({ success: true, data: await service.deleteStudio() });
}
