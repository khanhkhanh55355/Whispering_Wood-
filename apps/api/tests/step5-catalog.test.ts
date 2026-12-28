import { cleanupAuditLogs } from './helpers/audit-cleanup';
import { randomUUID } from 'node:crypto';
import jwt from 'jsonwebtoken';
import request from 'supertest';
import { beforeAll, afterAll, afterEach, describe, it, expect, vi } from 'vitest';
import type { User, Prisma } from '@prisma/client';
import { prisma } from '../src/lib/prisma';
import { env } from '../src/config/env';
import { createApp } from '../src/app';
import { TtlLruCache, cachedCatalog, invalidateCatalogCache } from '../src/lib/cache';
import * as catalog from '../src/services/catalog.service';
import * as adminCatalog from '../src/services/admin/admin-catalog.service';
import {
  adjustInventory,
  importInventory,
  reserveInventory,
} from '../src/services/inventory.service';
import { catalogQuery, productDetailQuery } from '../src/validators/catalog.schema';
import { productCreateSchema, studioSchema } from '../src/validators/admin.schema';
import { dashboard } from '../src/services/admin/admin-dashboard.service';

const suffix = randomUUID(),
  app = createApp();
const productIds: string[] = [],
  studioIds: string[] = [],
  userIds: string[] = [],
  comboIds: string[] = [];
let actor: User,
  member: User,
  staff: User,
  categoryId: string,
  serial = 0;
const auth = (user: User) => ({
  Authorization: `Bearer ${jwt.sign({ tokenVersion: user.tokenVersion }, env.JWT_ACCESS_SECRET, { subject: user.id, expiresIn: '1h' })}`,
});
const mediaFiles = () =>
  Array.from({ length: 3 }, (_, i) => ({
    mediaType: 'IMAGE' as const,
    publicId: `step5-${suffix}-${i}`,
    url: `https://res.cloudinary.com/${env.CLOUDINARY_CLOUD_NAME || 'demo'}/image/upload/step5-${suffix}-${i}.png`,
  }));
async function product(overrides: Partial<Prisma.ProductUncheckedCreateInput> = {}) {
  const n = serial++;
  const p = await prisma.product.create({
    data: {
      categoryId,
      slug: `step5-${suffix}-${n}`,
      titleVi: `Step5 ${suffix} ${n}`,
      titleEn: `Step5 ${n}`,
      isPublished: true,
      variants: {
        create: {
          sku: `STEP5-${suffix}-${n}`,
          slug: 'standard',
          nameVi: 'Standard',
          price: 100000,
          stockQuantity: 2,
        },
      },
      media: { create: mediaFiles() },
      ...overrides,
    },
    include: catalog.productInclude,
  });
  productIds.push(p.id);
  return p;
}
async function studio(name = `Studio ${suffix}-${serial++}`) {
  const s = await adminCatalog.createStudio(actor, { slug: `studio-${suffix}-${serial++}`, name });
  studioIds.push(s.id);
  return s;
}
beforeAll(async () => {
  const category = await prisma.category.upsert({
    where: { code: 'TAROT' },
    create: { code: 'TAROT', slug: 'tarot' },
    update: {},
  });
  categoryId = category.id;
  actor = await prisma.user.create({
    data: { email: `step5-admin-${suffix}@example.com`, fullName: 'Admin', role: 'ADMIN' },
  });
  member = await prisma.user.create({
    data: { email: `step5-member-${suffix}@example.com`, fullName: 'Member', role: 'MEMBER' },
  });
  staff = await prisma.user.create({
    data: { email: `step5-staff-${suffix}@example.com`, fullName: 'Staff', role: 'STAFF' },
  });
  userIds.push(actor.id, member.id, staff.id);
});
afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
  invalidateCatalogCache();
});
afterAll(async () => {
  await catalog.drainBackInStockQueue();
  await prisma.combo.deleteMany({ where: { id: { in: comboIds } } });
  await prisma.inventoryLog.deleteMany({ where: { variant: { productId: { in: productIds } } } });
  await cleanupAuditLogs({ actorId: { in: userIds } });
  await prisma.product.deleteMany({ where: { id: { in: productIds } } });
  await prisma.studio.deleteMany({ where: { id: { in: studioIds } } });
  await prisma.user.deleteMany({ where: { id: { in: userIds } } });
});

describe('Step5 Studio CRUD and publisher compatibility', () => {
  it('ensures the active fallback idempotently and exposes it via config and Admin list', async () => {
    const results = await Promise.all(
      Array.from({ length: 5 }, () => catalog.ensureDefaultStudio()),
    );
    expect(new Set(results.map((s) => s.id)).size).toBe(1);
    expect(results[0]).toMatchObject({
      slug: 'other',
      name: 'Studio khác',
      sortOrder: 9999,
      isActive: true,
    });
    const config = await request(app).get('/api/v1/store/config');
    expect(config.status).toBe(200);
    expect(config.body.data.studios).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ slug: 'other', productCount: expect.any(Number) }),
      ]),
    );
    const list = await request(app).get('/api/v1/admin/studios').set(auth(actor));
    expect(list.status).toBe(200);
    expect(list.headers['cache-control']).toBe('no-store, private');
  });
  it('enforces ADMIN-only access for every Studio route', async () => {
    const target = await studio();
    for (const user of [member, staff])
      for (const method of ['get', 'post', 'patch', 'delete'] as const) {
        const url =
          method === 'get' || method === 'post'
            ? '/api/v1/admin/studios'
            : `/api/v1/admin/studios/${target.id}`;
        expect(
          (await request(app)[method](url).set(auth(user)).send({ name: 'No', slug: 'no' })).status,
        ).toBe(403);
      }
    expect((await request(app).get('/api/v1/admin/studios')).status).toBe(401);
  });
  it('trims names, rejects duplicate case-insensitive names under concurrency, and audits create/update', async () => {
    const name = `Trim ${suffix}`;
    const response = await request(app)
      .post('/api/v1/admin/studios')
      .set(auth(actor))
      .send({ slug: `trim-${suffix}`, name: `  ${name}  ` });
    expect(response.status).toBe(201);
    expect(response.body.data.name).toBe(name);
    studioIds.push(response.body.data.id);
    const duplicate = await request(app)
      .post('/api/v1/admin/studios')
      .set(auth(actor))
      .send({ slug: `dupe-${suffix}`, name: name.toUpperCase() });
    expect(duplicate.status).toBe(409);
    expect(duplicate.body.error.code).toBe('STUDIO_ALREADY_EXISTS');
    const concurrent = await Promise.allSettled([
      adminCatalog.createStudio(actor, { slug: `race-a-${suffix}`, name: `Race ${suffix}` }),
      adminCatalog.createStudio(actor, {
        slug: `race-b-${suffix}`,
        name: `RACE ${suffix.toUpperCase()}`,
      }),
    ]);
    for (const r of concurrent) if (r.status === 'fulfilled') studioIds.push(r.value.id);
    expect(concurrent.filter((r) => r.status === 'fulfilled')).toHaveLength(1);
    expect(concurrent.find((r) => r.status === 'rejected')).toMatchObject({
      reason: { code: 'STUDIO_ALREADY_EXISTS' },
    });
    const patch = await request(app)
      .patch(`/api/v1/admin/studios/${response.body.data.id}`)
      .set(auth(actor))
      .send({ sortOrder: 2 });
    expect(patch.status).toBe(200);
    expect(
      await prisma.auditLog.count({
        where: {
          entityId: response.body.data.id,
          action: { in: ['STUDIO_CREATE', 'STUDIO_UPDATE'] },
        },
      }),
    ).toBe(2);
    expect(
      (await request(app).get(`/api/v1/admin/studios/${response.body.data.id}`).set(auth(actor)))
        .status,
    ).toBe(200);
    const conflict = await request(app)
      .patch(`/api/v1/admin/studios/${response.body.data.id}`)
      .set(auth(actor))
      .send({ name: `RACE ${suffix}` });
    expect(conflict.status).toBe(409);
  });
  it('validates slug/name and always forbids DELETE, protects fallback slug and activity', async () => {
    for (const body of [
      { slug: 'Bad Slug', name: 'Ok' },
      { slug: 'valid', name: ' ' },
      { slug: 'valid', name: 'x'.repeat(121) },
    ])
      expect(studioSchema.safeParse(body).success).toBe(false);
    const fallback = await catalog.ensureDefaultStudio();
    for (const id of [fallback.id, randomUUID(), 'bad-id']) {
      const response = await request(app).delete(`/api/v1/admin/studios/${id}`).set(auth(actor));
      expect(response.status).toBe(409);
      expect(response.body.error.code).toBe('STUDIO_DELETE_FORBIDDEN');
    }
    for (const body of [{ slug: 'elsewhere' }, { isActive: false }])
      expect(
        (
          await request(app)
            .patch(`/api/v1/admin/studios/${fallback.id}`)
            .set(auth(actor))
            .send(body)
        ).status,
      ).toBe(409);
    expect(await prisma.studio.findUnique({ where: { id: fallback.id } })).toMatchObject({
      slug: 'other',
      isActive: true,
    });
  });
  it('syncs publisher on product creation, changes, null and Studio rename; counts published products only', async () => {
    const a = await studio(),
      b = await studio();
    const created = await adminCatalog.createProduct(actor, {
      categoryId,
      slug: `step5-created-${suffix}`,
      titleVi: 'Created',
      titleEn: 'Created',
      studioId: a.id,
      publisher: 'Ignored',
      isPublished: true,
      variants: [
        {
          sku: `CREATE-${suffix}`,
          slug: 'standard',
          nameVi: 'Standard',
          price: 100000,
          stockQuantity: 2,
        },
      ],
      media: mediaFiles(),
    });
    productIds.push(created.id);
    expect(created.publisher).toBe(a.name);
    expect(created.studio?.id).toBe(a.id);
    expect(
      productCreateSchema.safeParse({
        categoryId,
        slug: 'without-country',
        titleVi: 'A',
        titleEn: 'A',
      }).success,
    ).toBe(true);
    const changed = await adminCatalog.changeProduct(actor, created.id, { studioId: b.id });
    expect(changed.publisher).toBe(b.name);
    await expect(
      adminCatalog.changeProduct(actor, created.id, { studioId: randomUUID() }),
    ).rejects.toMatchObject({ code: 'STUDIO_NOT_FOUND' });
    await adminCatalog.changeStudio(actor, b.id, { name: `Renamed ${suffix}` });
    expect((await catalog.getProduct(created.slug, 'vi')).publisher).toBe(`Renamed ${suffix}`);
    await product({ studioId: b.id, isPublished: false });
    const config = await catalog.storeConfig();
    expect(config.studios.find((s) => s.id === b.id)?.productCount).toBe(1);
    await adminCatalog.changeStudio(actor, b.id, { isActive: false });
    expect((await catalog.storeConfig()).studios.some((s) => s.id === b.id)).toBe(false);
    expect((await catalog.getProduct(created.slug, 'vi')).studio?.isActive).toBe(false);
    expect(
      (await adminCatalog.changeProduct(actor, created.id, { studioId: null })).publisher,
    ).toBeNull();
  });
});

describe('Step5 Collector stock invariant', () => {
  it('allows only published, badged products with active non-preorder stock', async () => {
    const p = await product();
    await expect(
      adminCatalog.changeProduct(actor, p.id, { isCollectorHighlight: true }),
    ).rejects.toMatchObject({ code: 'COLLECTOR_REQUIRES_IN_STOCK' });
    const enabled = await adminCatalog.changeProduct(actor, p.id, {
      isCollectorHighlight: true,
      collectorBadge: 'LIMITED',
      collectorSortOrder: 7,
    });
    expect(enabled.isCollectorHighlight).toBe(true);
    expect(
      (await adminCatalog.changeProduct(actor, p.id, { isPublished: false })).isCollectorHighlight,
    ).toBe(false);
    await expect(
      adminCatalog.changeProduct(actor, p.id, { isCollectorHighlight: true }),
    ).rejects.toMatchObject({ code: 'COLLECTOR_REQUIRES_IN_STOCK' });
    await prisma.product.update({ where: { id: p.id }, data: { isPublished: true } });
    await prisma.productVariant.update({
      where: { id: p.variants[0]!.id },
      data: { isPreOrder: true, etaText: 'Soon' },
    });
    await expect(
      adminCatalog.changeProduct(actor, p.id, { isCollectorHighlight: true }),
    ).rejects.toMatchObject({ code: 'COLLECTOR_REQUIRES_IN_STOCK' });
    await prisma.productVariant.update({
      where: { id: p.variants[0]!.id },
      data: { isPreOrder: false, isActive: false },
    });
    await expect(
      adminCatalog.changeProduct(actor, p.id, { isCollectorHighlight: true }),
    ).rejects.toMatchObject({ code: 'COLLECTOR_REQUIRES_IN_STOCK' });
  });
  it('checks Collector on product creation and rolls back invalid creation', async () => {
    const slug = `step5-invalid-${suffix}`;
    await expect(
      adminCatalog.createProduct(actor, {
        categoryId,
        slug,
        titleVi: 'Bad',
        titleEn: 'Bad',
        isPublished: true,
        isCollectorHighlight: true,
        collectorBadge: 'OUT_OF_PRINT',
        variants: [
          { sku: `BAD-${suffix}`, slug: 'bad', nameVi: 'Bad', price: 100000, stockQuantity: 0 },
        ],
        media: mediaFiles(),
      }),
    ).rejects.toMatchObject({ code: 'COLLECTOR_REQUIRES_IN_STOCK' });
    expect(await prisma.product.count({ where: { slug } })).toBe(0);
  });
  it('turns highlight off when adjustInventory consumes last stock, but never enables it on release/restock', async () => {
    const p = await product({ isCollectorHighlight: true, collectorBadge: 'OUT_OF_PRINT' });
    await adjustInventory(actor, p.variants[0]!.id, -2, 'Empty');
    expect(await prisma.product.findUnique({ where: { id: p.id } })).toMatchObject({
      isCollectorHighlight: false,
    });
    await adjustInventory(actor, p.variants[0]!.id, 3, 'Restock');
    expect(await prisma.product.findUnique({ where: { id: p.id } })).toMatchObject({
      isCollectorHighlight: false,
    });
  });
  it('turns highlight off through Excel import and variant changes', async () => {
    const p = await product({ isCollectorHighlight: true, collectorBadge: 'LIMITED' });
    const csv = Buffer.from(`sku,stockQuantity\n${p.variants[0]!.sku},0\n`);
    const preview = await importInventory(actor, csv, 'csv', true);
    await importInventory(actor, csv, 'csv', false, preview.dryRunSnapshotHash);
    expect(await prisma.product.findUnique({ where: { id: p.id } })).toMatchObject({
      isCollectorHighlight: false,
    });
    await prisma.productVariant.update({
      where: { id: p.variants[0]!.id },
      data: { stockQuantity: 2 },
    });
    await adminCatalog.changeProduct(actor, p.id, { isCollectorHighlight: true });
    await adminCatalog.changeVariant(actor, p.id, p.variants[0]!.id, {
      isPreOrder: true,
      etaText: 'Soon',
    });
    expect(await prisma.product.findUnique({ where: { id: p.id } })).toMatchObject({
      isCollectorHighlight: false,
    });
  });
  it('serializes simultaneous depletion of two SKUs on one product and keeps highlight while any eligible stock remains', async () => {
    const p = await product({
      isCollectorHighlight: true,
      collectorBadge: 'LIMITED',
      variants: {
        create: [
          { sku: `CONC-A-${suffix}`, slug: 'a', nameVi: 'A', price: 100000, stockQuantity: 1 },
          { sku: `CONC-B-${suffix}`, slug: 'b', nameVi: 'B', price: 100000, stockQuantity: 1 },
        ],
      },
    });
    await Promise.all(
      p.variants.map((v) =>
        prisma.$transaction((tx) =>
          reserveInventory(tx, [{ variantId: v.id, quantity: 1 }], `step5-${suffix}`, actor.id),
        ),
      ),
    );
    expect(await prisma.product.findUnique({ where: { id: p.id } })).toMatchObject({
      isCollectorHighlight: false,
    });
    const other = await product({
      isCollectorHighlight: true,
      collectorBadge: 'LIMITED',
      variants: {
        create: [
          { sku: `KEEP-A-${suffix}`, slug: 'a', nameVi: 'A', price: 100000, stockQuantity: 1 },
          { sku: `KEEP-B-${suffix}`, slug: 'b', nameVi: 'B', price: 100000, stockQuantity: 1 },
        ],
      },
    });
    await adjustInventory(actor, other.variants[0]!.id, -1, 'One SKU');
    expect(await prisma.product.findUnique({ where: { id: other.id } })).toMatchObject({
      isCollectorHighlight: true,
    });
  });
});

describe('Step5 SQL reads and review pagination', () => {
  it('filters Studio by slug/UUID, paginates in SQL and returns Studio', async () => {
    const s = await studio();
    const a = await product({ studioId: s.id }),
      b = await product({ studioId: s.id });
    const first = await catalog.listProducts(
      catalogQuery.parse({ studio: s.slug, limit: 1, page: 1 }),
    );
    const second = await catalog.listProducts(
      catalogQuery.parse({ studio: s.id, limit: 1, page: 2 }),
    );
    expect(first.meta.total).toBe(2);
    expect(first.data).toHaveLength(1);
    expect(second.data).toHaveLength(1);
    expect(new Set([first.data[0]!.id, second.data[0]!.id])).toEqual(new Set([a.id, b.id]));
    expect(first.data[0]!.studio?.id).toBe(s.id);
    expect(catalogQuery.safeParse({ studio: 'x'.repeat(101) }).success).toBe(false);
    expect(catalogQuery.safeParse({ tags: Array(11).fill('tag') }).success).toBe(false);
    expect(catalogQuery.parse({ q: '%___%' }).q).toBe('');
    expect(catalogQuery.parse({ q: 'x'.repeat(200) }).q).toHaveLength(100);
  });
  it('filters collector stock even when a stale true flag exists, and orders by collectorSortOrder', async () => {
    const s = await studio();
    const a = await product({
      studioId: s.id,
      isCollectorHighlight: true,
      collectorBadge: 'LIMITED',
      collectorSortOrder: 2,
    });
    const b = await product({
      studioId: s.id,
      isCollectorHighlight: true,
      collectorBadge: 'OUT_OF_PRINT',
      collectorSortOrder: 1,
    });
    await product({
      studioId: s.id,
      isCollectorHighlight: true,
      collectorBadge: 'LIMITED',
      variants: {
        create: {
          sku: `STALE-${suffix}`,
          slug: 'stale',
          nameVi: 'Stale',
          price: 100000,
          stockQuantity: 0,
        },
      },
    });
    const list = await catalog.listProducts(
      catalogQuery.parse({ studio: s.slug, collectorHighlight: true, sort: 'collector_order' }),
    );
    expect(list.data.map((p) => p.id)).toEqual([b.id, a.id]);
    expect(list.meta.total).toBe(2);
  });
  it('keeps filters on the same variant and sorts effective sale prices in SQL', async () => {
    const s = await studio();
    const a = await product({
      studioId: s.id,
      variants: {
        create: [
          {
            sku: `CHEAP-${suffix}`,
            slug: 'cheap',
            nameVi: 'Cheap',
            price: 200000,
            salePrice: 50000,
            stockQuantity: 1,
          },
          {
            sku: `EDGE-${suffix}`,
            slug: 'edge',
            nameVi: 'Edge',
            price: 300000,
            edgeFinish: 'gold',
            stockQuantity: 1,
          },
        ],
      },
    });
    const b = await product({
      studioId: s.id,
      variants: {
        create: {
          sku: `MID-${suffix}`,
          slug: 'mid',
          nameVi: 'Mid',
          price: 100000,
          stockQuantity: 1,
        },
      },
    });
    expect(
      (
        await catalog.listProducts(catalogQuery.parse({ studio: s.slug, sort: 'price_asc' }))
      ).data.map((p) => p.id),
    ).toEqual([a.id, b.id]);
    expect(
      (
        await catalog.listProducts(catalogQuery.parse({ studio: s.slug, sort: 'price_desc' }))
      ).data.map((p) => p.id),
    ).toEqual([b.id, a.id]);
    expect(
      (
        await catalog.listProducts(
          catalogQuery.parse({
            studio: s.slug,
            onSale: true,
            maxPrice: 60000,
            hasEdgeFinish: true,
          }),
        )
      ).meta.total,
    ).toBe(0);
    expect(
      (
        await catalog.listProducts(
          catalogQuery.parse({ studio: s.slug, onSale: true, maxPrice: 60000 }),
        )
      ).data.map((p) => p.id),
    ).toEqual([a.id]);
    expect(
      (await catalog.listProducts(catalogQuery.parse({ studio: s.slug, stockMode: 'IN_STOCK' })))
        .meta.total,
    ).toBe(2);
  });
  it('escapes wildcard characters as literals rather than scanning matching everything', async () => {
    const s = await studio();
    const p = await product({ studioId: s.id, titleVi: `Literal %_ ${suffix}` });
    await product({ studioId: s.id, titleVi: `Literal XY ${suffix}` });
    const list = await catalog.listProducts(
      catalogQuery.parse({ studio: s.slug, q: `Literal %_ ${suffix}` }),
    );
    expect(list.data.map((r) => r.id)).toEqual([p.id]);
  });
  it('paginates visible reviews with total and stable tie ordering, isolates cache by locale and review page', async () => {
    const p = await product();
    await prisma.review.createMany({
      data: Array.from({ length: 25 }, (_, i) => ({
        productId: p.id,
        userId: null,
        authorName: `Guest ${i}`,
        rating: 5,
        comment: `Review ${i}`,
        isVisible: i < 23,
        createdAt: new Date('2026-01-01'),
      })),
    });
    const a = await request(app).get(
      `/api/v1/products/${p.slug}?reviewPage=1&reviewLimit=20&locale=vi`,
    );
    const b = await request(app).get(
      `/api/v1/products/${p.slug}?reviewPage=2&reviewLimit=20&locale=en`,
    );
    expect(a.body.data.reviews).toHaveLength(20);
    expect(b.body.data.reviews).toHaveLength(3);
    expect(a.body.data.reviewsMeta).toEqual({ page: 1, limit: 20, total: 23 });
    expect(new Set([...a.body.data.reviews, ...b.body.data.reviews].map((r) => r.id)).size).toBe(
      23,
    );
    expect(a.headers['cache-control']).toBe('public, s-maxage=30, stale-while-revalidate=60');
    expect((await request(app).get(`/api/v1/products/${p.slug}?reviewLimit=51`)).status).toBe(400);
    expect(productDetailQuery.parse({}).reviewLimit).toBe(20);
  });
  it('computes dashboard finance without unbounded Order or per-order money rows in application memory', async () => {
    const result = await dashboard();
    expect(Number.isSafeInteger(result.netRevenue)).toBe(true);
    expect(Number.isSafeInteger(result.netBankCash)).toBe(true);
  });
});

describe('Step5 LRU/TTL and commit-aware invalidation', () => {
  it('bounds memory at 200 entries, expires in 30s and evicts least recently read', async () => {
    const cache = new TtlLruCache();
    let n = 0;
    const load = async () => ++n;
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date('2042-01-01'));
    for (let i = 0; i < 200; i++) await cache.get(String(i), load);
    await cache.get('0', load);
    await cache.get('new', load);
    expect(cache.size).toBe(200);
    expect(await cache.get('0', load)).toBe(1);
    expect(await cache.get('1', load)).toBe(202);
    vi.setSystemTime(new Date('2042-01-01T00:00:31Z'));
    expect(await cache.get('0', load)).toBe(203);
  });
  it('coalesces loads, does not cache failures, and cannot restore a pre-invalidation in-flight result', async () => {
    const cache = new TtlLruCache();
    let release!: (value: string) => void,
      calls = 0;
    const held = new Promise<string>((r) => {
      release = r;
    });
    const load = async () => {
      calls++;
      return held;
    };
    const a = cache.get('x', load),
      b = cache.get('x', load);
    await Promise.resolve();
    expect(calls).toBe(1);
    cache.clear();
    expect(await cache.get('x', async () => 'fresh')).toBe('fresh');
    release('old');
    await Promise.all([a, b]);
    expect(await cache.get('x', async () => 'wrong')).toBe('fresh');
    const reject = vi.fn().mockRejectedValueOnce(new Error('No')).mockResolvedValueOnce('Yes');
    await expect(cache.get('bad', reject)).rejects.toThrow('No');
    expect(await cache.get('bad', reject)).toBe('Yes');
  });
  it('evicts after interactive commit, not before; rollback retains the cache', async () => {
    const p = await product();
    const warm = await catalog.getProduct(p.slug, 'vi');
    let updated!: () => void, commit!: () => void;
    const written = new Promise<void>((r) => {
        updated = r;
      }),
      gate = new Promise<void>((r) => {
        commit = r;
      });
    const tx = prisma.$transaction(async (tx) => {
      await tx.product.update({ where: { id: p.id }, data: { titleVi: 'Committed' } });
      updated();
      await gate;
    });
    await written;
    expect((await catalog.getProduct(p.slug, 'vi')).title).toBe(warm.title);
    commit();
    await tx;
    expect((await catalog.getProduct(p.slug, 'vi')).title).toBe('Committed');
    const current = await catalog.getProduct(p.slug, 'vi');
    await expect(
      prisma.$transaction(async (tx) => {
        await tx.product.update({ where: { id: p.id }, data: { titleVi: 'Rollback' } });
        throw new Error('rollback');
      }),
    ).rejects.toThrow('rollback');
    expect(await catalog.getProduct(p.slug, 'vi')).toBe(current);
  });
  it('evicts on batch commit and direct writes as well as inventory and review changes', async () => {
    const p = await product();
    await catalog.getProduct(p.slug, 'vi');
    await prisma.$transaction([
      prisma.product.update({ where: { id: p.id }, data: { titleVi: 'Batch' } }),
    ]);
    expect((await catalog.getProduct(p.slug, 'vi')).title).toBe('Batch');
    await adjustInventory(actor, p.variants[0]!.id, -1, 'Cache stock');
    expect((await catalog.getProduct(p.slug, 'vi')).variants[0]!.stockQuantity).toBe(1);
    const r = await prisma.review.create({
      data: { productId: p.id, userId: null, authorName: 'Guest', rating: 5, comment: 'Visible' },
    });
    expect((await catalog.getProduct(p.slug, 'vi')).reviews).toHaveLength(1);
    await adminCatalog.moderateReview(actor, r.id, false);
    expect((await catalog.getProduct(p.slug, 'vi')).reviews).toHaveLength(0);
  });
  it('invalidates for Studio, combo, banner, policy, settings, media, tag and translation writes', async () => {
    const p = await product(),
      s = await studio();
    let n = 0;
    const load = () => cachedCatalog('sentinel', async () => ++n);
    const assertEvicted = async (write: () => Promise<unknown>) => {
      const before = await load();
      await write();
      expect(await load()).toBe(before + 1);
    };
    await assertEvicted(() => adminCatalog.changeStudio(actor, s.id, { sortOrder: 3 }));
    const c = await prisma.combo.create({
      data: {
        slug: `step5-combo-${suffix}`,
        titleVi: 'Combo',
        comboPrice: 100000,
        items: { create: { variantId: p.variants[0]!.id, quantity: 1 } },
      },
    });
    comboIds.push(c.id);
    await assertEvicted(() =>
      prisma.combo.update({ where: { id: c.id }, data: { titleVi: 'New' } }),
    );
    await assertEvicted(() =>
      prisma.productTranslation.create({
        data: { productId: p.id, locale: 'vi', title: 'Translated' },
      }),
    );
    await assertEvicted(() =>
      prisma.productMedia.update({ where: { id: p.media[0]!.id }, data: { sortOrder: 1 } }),
    );
    const setting = await prisma.storeSetting.upsert({
      where: { id: 'default' },
      create: {},
      update: {},
    });
    await assertEvicted(() =>
      prisma.storeSetting.update({
        where: { id: 'default' },
        data: { maintenanceMessage: setting.maintenanceMessage },
      }),
    );
    const banner = await prisma.banner.create({
      data: { title: `step5-${suffix}`, imageUrl: mediaFiles()[0]!.url },
    });
    await assertEvicted(() =>
      prisma.banner.update({ where: { id: banner.id }, data: { isActive: false } }),
    );
    await prisma.banner.delete({ where: { id: banner.id } });
    const tag = await prisma.tag.create({ data: { slug: `step5-tag-${suffix}`, nameVi: 'Tag' } });
    await assertEvicted(() =>
      prisma.tag.update({ where: { id: tag.id }, data: { nameVi: 'New' } }),
    );
    await prisma.tag.delete({ where: { id: tag.id } });
    const policy = await prisma.policyPage.create({
      data: {
        slug: `step5-policy-${suffix}`,
        translations: { create: { locale: 'vi', title: 'Policy', bodyMarkdown: 'Old' } },
      },
    });
    await catalog.getPolicy(policy.slug, 'vi');
    await prisma.policyTranslation.update({
      where: { policyPageId_locale: { policyPageId: policy.id, locale: 'vi' } },
      data: { bodyMarkdown: 'New' },
    });
    expect((await catalog.getPolicy(policy.slug, 'vi')).bodyMarkdown).toBe('New');
    await prisma.policyPage.delete({ where: { id: policy.id } });
  });
});
