import { randomUUID } from 'node:crypto';
import jwt from 'jsonwebtoken';
import request from 'supertest';
import { beforeAll, afterAll, describe, it, expect } from 'vitest';
import type { User } from '@prisma/client';
import { prisma } from '../src/lib/prisma';
import { env } from '../src/config/env';
import { createApp } from '../src/app';
import { cleanupAuditLogs } from './helpers/audit-cleanup';

const suffix = randomUUID().slice(0, 8);
const app = createApp();
const productIds: string[] = [];
const studioIds: string[] = [];
const tagIds: string[] = [];
const userIds: string[] = [];

let admin: User;
let staff: User;
let categoryId: string;
let studioAId: string;
let studioBId: string;
let tagAId: string;
let tagBId: string;

const auth = (user: User) => ({
  Authorization: `Bearer ${jwt.sign({ tokenVersion: user.tokenVersion }, env.JWT_ACCESS_SECRET, {
    subject: user.id,
    expiresIn: '1h',
  })}`,
});

const sampleMedia = (key: string) =>
  Array.from({ length: 3 }, (_, i) => ({
    mediaType: 'IMAGE' as const,
    publicId: `invux-${suffix}-${key}-${i}`,
    url: `https://res.cloudinary.com/${env.CLOUDINARY_CLOUD_NAME || 'demo'}/image/upload/invux-${suffix}-${key}-${i}.png`,
    role: i === 0 ? ('COVER' as const) : ('GALLERY' as const),
    sortOrder: i,
  }));

beforeAll(async () => {
  const cat = await prisma.category.findFirst({ where: { code: 'TAROT' } });
  if (!cat) throw new Error('TAROT category missing in test DB');
  categoryId = cat.id;

  admin = await prisma.user.create({
    data: {
      email: `invux-admin-${suffix}@whispering.test`,
      canonicalEmail: `invux-admin-${suffix}@whispering.test`,
      fullName: 'Inventory UX Admin',
      role: 'ADMIN',
      passwordHash: 'x',
    },
  });
  staff = await prisma.user.create({
    data: {
      email: `invux-staff-${suffix}@whispering.test`,
      canonicalEmail: `invux-staff-${suffix}@whispering.test`,
      fullName: 'Inventory UX Staff',
      role: 'STAFF',
      passwordHash: 'x',
    },
  });
  userIds.push(admin.id, staff.id);

  const studioA = await prisma.studio.create({
    data: { slug: `invux-studio-a-${suffix}`, name: `InvUX Studio A ${suffix}`, isActive: true },
  });
  const studioB = await prisma.studio.create({
    data: { slug: `invux-studio-b-${suffix}`, name: `InvUX Studio B ${suffix}`, isActive: true },
  });
  studioAId = studioA.id;
  studioBId = studioB.id;
  studioIds.push(studioA.id, studioB.id);

  const tagA = await prisma.tag.create({
    data: { slug: `invux-tag-a-${suffix}`, nameVi: `Nhãn A ${suffix}` },
  });
  const tagB = await prisma.tag.create({
    data: { slug: `invux-tag-b-${suffix}`, nameVi: `Nhãn B ${suffix}` },
  });
  tagAId = tagA.id;
  tagBId = tagB.id;
  tagIds.push(tagA.id, tagB.id);
});

afterAll(async () => {
  await cleanupAuditLogs({ actorId: { in: userIds } });
  if (productIds.length) {
    await prisma.product.deleteMany({ where: { id: { in: productIds } } });
  }
  if (tagIds.length) {
    await prisma.tag.deleteMany({ where: { id: { in: tagIds } } });
  }
  if (studioIds.length) {
    await prisma.studio.deleteMany({ where: { id: { in: studioIds } } });
  }
  if (userIds.length) {
    await prisma.user.deleteMany({ where: { id: { in: userIds } } });
  }
});

describe('Admin Inventory & Product Catalog UX APIs', () => {
  it('filters, sorts, and computes saved-view counts on GET /admin/products and blocks STAFF', async () => {
    const pReady = await prisma.product.create({
      data: {
        categoryId,
        studioId: studioAId,
        publisher: `InvUX Studio A ${suffix}`,
        slug: `invux-ready-${suffix}`,
        titleVi: `Bài Trăng Sáng ${suffix}`,
        titleEn: `Bright Moon Deck ${suffix}`,
        isPublished: true,
        variants: {
          create: {
            sku: `INVUX-MOON-${suffix}`,
            slug: 'standard',
            nameVi: 'Tiêu chuẩn',
            price: 850000,
            salePrice: 720000,
            stockQuantity: 2,
            lowStockThreshold: 3,
            isActive: true,
          },
        },
        media: { create: sampleMedia('ready') },
      },
    });
    const pDraft = await prisma.product.create({
      data: {
        categoryId,
        studioId: studioBId,
        publisher: `InvUX Studio B ${suffix}`,
        slug: `invux-draft-${suffix}`,
        titleVi: `Bài Rừng Đêm ${suffix}`,
        titleEn: `Night Forest Deck ${suffix}`,
        isPublished: false,
        variants: {
          create: {
            sku: `INVUX-FOREST-${suffix}`,
            slug: 'preorder',
            nameVi: 'Bản Pre-order',
            price: 1200000,
            stockQuantity: 0,
            lowStockThreshold: 2,
            isPreOrder: true,
            etaText: 'Dự kiến tháng sau',
            isActive: true,
          },
        },
      },
    });
    productIds.push(pReady.id, pDraft.id);

    const staffRes = await request(app).get('/api/v1/admin/products').set(auth(staff));
    expect(staffRes.status).toBe(403);

    const bySku = await request(app)
      .get(`/api/v1/admin/products?q=INVUX-MOON-${suffix}`)
      .set(auth(admin));
    expect(bySku.status).toBe(200);
    expect(bySku.body.data.map((p: { id: string }) => p.id)).toEqual([pReady.id]);
    expect(bySku.body.counts.all).toBeGreaterThanOrEqual(2);
    expect(bySku.body.counts.onSale).toBeGreaterThanOrEqual(1);

    const onSale = await request(app)
      .get(`/api/v1/admin/products?q=${suffix}&stockFilter=ON_SALE&studioId=${studioAId}`)
      .set(auth(admin));
    expect(onSale.status).toBe(200);
    expect(onSale.body.data.map((p: { id: string }) => p.id)).toEqual([pReady.id]);

    const orderFilter = await request(app)
      .get(`/api/v1/admin/products?q=${suffix}&stockFilter=ORDER_OR_PREORDER&status=DRAFT`)
      .set(auth(admin));
    expect(orderFilter.status).toBe(200);
    expect(orderFilter.body.data.map((p: { id: string }) => p.id)).toEqual([pDraft.id]);

    const stockAsc = await request(app)
      .get(`/api/v1/admin/products?q=${suffix}&sort=stock_asc`)
      .set(auth(admin));
    expect(stockAsc.status).toBe(200);
    expect(stockAsc.body.data[0].id).toBe(pDraft.id);
    expect(stockAsc.body.data[1].id).toBe(pReady.id);
  });

  it('lists flat SKU matrix on GET /admin/inventory with waitlist counts', async () => {
    const p = await prisma.product.create({
      data: {
        categoryId,
        studioId: studioAId,
        slug: `invux-sku-${suffix}`,
        titleVi: `Bài Chờ Hàng ${suffix}`,
        titleEn: `Waitlist Deck ${suffix}`,
        isPublished: true,
        variants: {
          create: {
            sku: `INVUX-WAIT-${suffix}`,
            slug: 'std',
            nameVi: 'Bản gốc',
            price: 650000,
            stockQuantity: 0,
            lowStockThreshold: 2,
            allowOrder: false,
            isActive: true,
          },
        },
        media: { create: sampleMedia('wait') },
      },
      include: { variants: true },
    });
    productIds.push(p.id);
    await prisma.backInStockSubscription.create({
      data: { variantId: p.variants[0]!.id, email: `wait-${suffix}@example.com`, locale: 'vi' },
    });

    const res = await request(app)
      .get(`/api/v1/admin/inventory?q=${suffix}&stockFilter=WAITLIST`)
      .set(auth(admin));
    expect(res.status).toBe(200);
    expect(res.body.data).toHaveLength(1);
    expect(res.body.data[0].sku).toBe(`INVUX-WAIT-${suffix}`);
    expect(res.body.data[0].waitingRestockQty).toBe(1);
    expect(res.body.data[0].product.coverUrl).toContain('res.cloudinary.com');
    expect(res.body.counts.waitlist).toBeGreaterThanOrEqual(1);
  });

  it('runs bulk actions (publish with skip, tags, studio, unpublish) and records audit log', async () => {
    const pEligible = await prisma.product.create({
      data: {
        categoryId,
        studioId: studioAId,
        slug: `invux-bulk-ok-${suffix}`,
        titleVi: `Bulk OK ${suffix}`,
        titleEn: `Bulk OK ${suffix}`,
        isPublished: false,
        variants: {
          create: {
            sku: `INVUX-BULK-OK-${suffix}`,
            slug: 'std',
            nameVi: 'Std',
            price: 500000,
            stockQuantity: 5,
            isActive: true,
          },
        },
        media: { create: sampleMedia('bulk') },
      },
    });
    const pMissingMedia = await prisma.product.create({
      data: {
        categoryId,
        studioId: studioAId,
        slug: `invux-bulk-miss-${suffix}`,
        titleVi: `Bulk Missing ${suffix}`,
        titleEn: `Bulk Missing ${suffix}`,
        isPublished: false,
        variants: {
          create: {
            sku: `INVUX-BULK-MISS-${suffix}`,
            slug: 'std',
            nameVi: 'Std',
            price: 500000,
            stockQuantity: 5,
            isActive: true,
          },
        },
      },
    });
    productIds.push(pEligible.id, pMissingMedia.id);

    const pub = await request(app)
      .post('/api/v1/admin/products/bulk')
      .set(auth(admin))
      .send({ productIds: [pEligible.id, pMissingMedia.id], action: 'PUBLISH' });
    expect(pub.status).toBe(200);
    expect(pub.body.data.updatedCount).toBe(1);
    expect(pub.body.data.skipped).toHaveLength(1);
    expect(pub.body.data.skipped[0].id).toBe(pMissingMedia.id);

    const addTags = await request(app)
      .post('/api/v1/admin/products/bulk')
      .set(auth(admin))
      .send({
        productIds: [pEligible.id, pMissingMedia.id],
        action: 'ADD_TAGS',
        tagIds: [tagAId, tagBId],
      });
    expect(addTags.status).toBe(200);
    expect(addTags.body.data.updatedCount).toBe(2);

    const removeTags = await request(app)
      .post('/api/v1/admin/products/bulk')
      .set(auth(admin))
      .send({ productIds: [pEligible.id], action: 'REMOVE_TAGS', tagIds: [tagAId] });
    expect(removeTags.status).toBe(200);
    const remainingTags = await prisma.productTag.findMany({ where: { productId: pEligible.id } });
    expect(remainingTags.map((t) => t.tagId)).toEqual([tagBId]);

    const setStudio = await request(app)
      .post('/api/v1/admin/products/bulk')
      .set(auth(admin))
      .send({
        productIds: [pEligible.id, pMissingMedia.id],
        action: 'SET_STUDIO',
        studioId: studioBId,
      });
    expect(setStudio.status).toBe(200);
    const refreshed = await prisma.product.findUniqueOrThrow({ where: { id: pEligible.id } });
    expect(refreshed.studioId).toBe(studioBId);
    expect(refreshed.publisher).toBe(`InvUX Studio B ${suffix}`);

    const unpub = await request(app)
      .post('/api/v1/admin/products/bulk')
      .set(auth(admin))
      .send({ productIds: [pEligible.id], action: 'UNPUBLISH' });
    expect(unpub.status).toBe(200);
    expect(
      (await prisma.product.findUniqueOrThrow({ where: { id: pEligible.id } })).isPublished,
    ).toBe(false);
  });

  it('duplicates a product as draft with zeroed stock, unique SKUs, and supports template & selected export', async () => {
    const src = await prisma.product.create({
      data: {
        categoryId,
        studioId: studioAId,
        slug: `invux-dup-${suffix}`,
        titleVi: `Bài Gốc ${suffix}`,
        titleEn: `Source Deck ${suffix}`,
        tarotSystem: 'RWS',
        skillLevel: 'COLLECTOR',
        isPublished: true,
        variants: {
          create: {
            sku: `INVUX-DUP-${suffix}`,
            slug: 'gilded',
            nameVi: 'Bản Mạ Vàng',
            price: 980000,
            stockQuantity: 12,
            paperGsm: '350gsm',
            cardCount: 78,
            isActive: true,
          },
        },
        translations: {
          create: { locale: 'vi', title: `Bài Gốc ${suffix}`, shortSummary: 'Tóm tắt gốc' },
        },
        tags: { create: [{ tagId: tagAId }] },
        media: { create: sampleMedia('dup') },
      },
    });
    productIds.push(src.id);

    const dup = await request(app)
      .post(`/api/v1/admin/products/${src.id}/duplicate`)
      .set(auth(admin));
    expect(dup.status).toBe(201);
    productIds.push(dup.body.data.id);
    expect(dup.body.data.isPublished).toBe(false);
    expect(dup.body.data.slug).toBe(`invux-dup-${suffix}-copy`);
    expect(dup.body.data.variants).toHaveLength(1);
    expect(dup.body.data.variants[0].sku).toBe(`INVUX-DUP-${suffix}-COPY`);
    expect(dup.body.data.variants[0].stockQuantity).toBe(0);
    expect(dup.body.data.variants[0].paperGsm).toBe('350gsm');
    expect(dup.body.data.media).toHaveLength(0);
    expect(dup.body.data.tags.map((t: { id: string }) => t.id)).toEqual([tagAId]);

    const tpl = await request(app)
      .get('/api/v1/admin/inventory/export-excel?format=csv&template=true')
      .set(auth(admin));
    expect(tpl.status).toBe(200);
    expect(tpl.text).toContain('SAMPLE-DECK-STD');

    const scoped = await request(app)
      .get(`/api/v1/admin/inventory/export-excel?format=csv&productIds=${src.id}`)
      .set(auth(admin));
    expect(scoped.status).toBe(200);
    expect(scoped.text).toContain(`INVUX-DUP-${suffix}`);
    expect(scoped.text).not.toContain(`INVUX-DUP-${suffix}-COPY`);
  });
});
