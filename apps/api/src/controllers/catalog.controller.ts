import type { Request, Response } from 'express';
import * as service from '../services/catalog.service';
import type { z } from 'zod';
import {
  catalogQuery,
  catalogPagination,
  certificatesQuery,
  localeQuery,
  postsQuery,
  productDetailQuery,
} from '../validators/catalog.schema';
export async function products(req: Request, res: Response) {
  res.json({
    success: true,
    ...(await service.listProducts(req.query as unknown as z.infer<typeof catalogQuery>)),
  });
}
export async function product(req: Request, res: Response) {
  const q = productDetailQuery.parse(req.query);
  res.json({
    success: true,
    data: await service.getProduct(String(req.params.slug), q.locale, q.reviewPage, q.reviewLimit),
  });
}
export async function combos(req: Request, res: Response) {
  const q = catalogPagination.parse(req.query);
  res.json({ success: true, ...(await service.listCombos(q.page, q.limit)) });
}
export async function combo(req: Request, res: Response) {
  res.json({ success: true, data: await service.getCombo(String(req.params.slug)) });
}
export async function config(_req: Request, res: Response) {
  res.json({ success: true, data: await service.storeConfig() });
}
export async function certificates(req: Request, res: Response) {
  const q = certificatesQuery.parse(req.query);
  res.json({ success: true, data: await service.listCertificates(q.studio) });
}
export async function policy(req: Request, res: Response) {
  res.json({
    success: true,
    data: await service.getPolicy(String(req.params.slug), localeQuery.parse(req.query).locale),
  });
}
export async function posts(req: Request, res: Response) {
  const q = postsQuery.parse(req.query);
  res.json({ success: true, ...(await service.listPosts(q)) });
}
export async function post(req: Request, res: Response) {
  res.json({
    success: true,
    data: await service.getPost(String(req.params.slug), localeQuery.parse(req.query).locale),
  });
}
export async function review(req: Request, res: Response) {
  res.status(201).json({
    success: true,
    data: await service.createReview(req.user!, String(req.params.id), req.body),
  });
}
export async function subscribeBackInStock(req: Request, res: Response) {
  res.status(201).json({
    success: true,
    data: await service.subscribeBackInStock(
      String(req.params.variantId),
      req.body.email,
      req.body.locale,
      req.user,
    ),
  });
}
