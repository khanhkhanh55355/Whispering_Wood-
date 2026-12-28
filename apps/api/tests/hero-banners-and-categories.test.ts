import { cleanupAuditLogs } from './helpers/audit-cleanup';
import { randomUUID } from 'node:crypto';
import request from 'supertest';
import jwt from 'jsonwebtoken';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createApp } from '../src/app';
import { prisma } from '../src/lib/prisma';
import { env } from '../src/config/env';

const app = createApp();
const suffix = randomUUID();
let adminId: string;
let staffId: string;
let adminToken: string;
let staffToken: string;
let tarotCategoryId: string;
let originalTarotImageUrl: string | null = null;
const createdBannerIds: string[] = [];

describe('Hero banners, category archways and scoped media signing', () => {
  beforeAll(async () => {
    for (const [code, slug] of [
      ['TAROT', 'tarot'],
      ['ORACLE', 'oracle'],
      ['LENORMAND', 'lenormand'],
      ['ACCESSORY', 'phu-kien'],
      ['OTHER', 'khac'],
    ] as const) {
      await prisma.category.upsert({ where: { code }, update: {}, create: { code, slug } });
    }
    const tarot = await prisma.category.findUniqueOrThrow({ where: { code: 'TAROT' } });
    tarotCategoryId = tarot.id;
    originalTarotImageUrl = tarot.imageUrl;

    const admin = await prisma.user.create({
      data: { email: `hero-admin-${suffix}@example.com`, fullName: 'Hero Admin', role: 'ADMIN' },
    });
    const staff = await prisma.user.create({
      data: { email: `hero-staff-${suffix}@example.com`, fullName: 'Hero Staff', role: 'STAFF' },
    });
    adminId = admin.id;
    staffId = staff.id;
    adminToken = jwt.sign({ tokenVersion: admin.tokenVersion }, env.JWT_ACCESS_SECRET, {
      subject: admin.id,
      expiresIn: '1h',
    });
    staffToken = jwt.sign({ tokenVersion: staff.tokenVersion }, env.JWT_ACCESS_SECRET, {
      subject: staff.id,
      expiresIn: '1h',
    });
  });

  afterAll(async () => {
    if (tarotCategoryId) {
      await prisma.category.update({
        where: { id: tarotCategoryId },
        data: { imageUrl: originalTarotImageUrl },
      });
    }
    if (createdBannerIds.length) {
      await prisma.banner.deleteMany({ where: { id: { in: createdBannerIds } } });
    }
    const actorIds = [adminId, staffId].filter(Boolean);
    if (actorIds.length) {
      await cleanupAuditLogs({ actorId: { in: actorIds } });
      await prisma.user.deleteMany({ where: { id: { in: actorIds } } });
    }
  });

  it('supports full Banner CRUD with description, translations, sorting, active filtering and AuditLog', async () => {
    const auth = { Authorization: `Bearer ${adminToken}` };
    const first = await request(app)
      .post('/api/v1/admin/banners')
      .set(auth)
      .send({
        title: `Slide Hai ${suffix}`,
        description: 'Mô tả tiếng Việt cho slide 2',
        translations: {
          en: { title: 'Second Slide', description: 'English description' },
          zh: { title: '第二张幻灯片' },
          ko: { title: '', description: '' },
        },
        imageUrl: 'https://res.cloudinary.com/demo/image/upload/hero-2.webp',
        mobileUrl: 'https://res.cloudinary.com/demo/image/upload/hero-2-mobile.webp',
        linkUrl: '/san-pham',
        sortOrder: 20,
        isActive: true,
      });
    expect(first.status).toBe(201);
    createdBannerIds.push(first.body.data.id);
    expect(first.body.data.description).toBe('Mô tả tiếng Việt cho slide 2');
    expect(first.body.data.translations).toEqual({
      en: { title: 'Second Slide', description: 'English description' },
      zh: { title: '第二张幻灯片' },
    });

    const second = await request(app)
      .post('/api/v1/admin/banners')
      .set(auth)
      .send({
        title: `Slide Một ${suffix}`,
        description: 'Mô tả slide đầu tiên',
        translations: { ko: { title: '첫 번째 슬라이드', description: '한국어 설명' } },
        imageUrl: 'https://res.cloudinary.com/demo/image/upload/hero-1.webp',
        sortOrder: 10,
        isActive: true,
      });
    expect(second.status).toBe(201);
    createdBannerIds.push(second.body.data.id);

    const inactive = await request(app)
      .post('/api/v1/admin/banners')
      .set(auth)
      .send({
        title: `Slide Ẩn ${suffix}`,
        imageUrl: 'https://res.cloudinary.com/demo/image/upload/hero-hidden.webp',
        sortOrder: 1,
        isActive: false,
      });
    expect(inactive.status).toBe(201);
    createdBannerIds.push(inactive.body.data.id);

    // Public store config returns active banners sorted by sortOrder ascending with description & translations
    const cfg = await request(app).get('/api/v1/store/config');
    expect(cfg.status).toBe(200);
    const ours = (
      cfg.body.data.banners as Array<{
        id: string;
        title: string;
        description: string | null;
        translations: Record<string, unknown> | null;
      }>
    ).filter((b) => createdBannerIds.includes(b.id));
    expect(ours.map((b) => b.id)).toEqual([second.body.data.id, first.body.data.id]);
    expect(ours[0]?.description).toBe('Mô tả slide đầu tiên');
    expect(ours[0]?.translations).toEqual({
      ko: { title: '첫 번째 슬라이드', description: '한국어 설명' },
    });

    // Patch banner description & clear translations
    const patched = await request(app)
      .patch(`/api/v1/admin/banners/${first.body.data.id}`)
      .set(auth)
      .send({ description: 'Mô tả đã cập nhật', translations: null, sortOrder: 5 });
    expect(patched.status).toBe(200);
    expect(patched.body.data.description).toBe('Mô tả đã cập nhật');
    expect(patched.body.data.translations).toBeNull();
    expect(patched.body.data.sortOrder).toBe(5);

    // Reject unknown locale in translations
    const badLocale = await request(app)
      .patch(`/api/v1/admin/banners/${first.body.data.id}`)
      .set(auth)
      .send({ translations: { fr: { title: 'Bonjour' } } });
    expect(badLocale.status).toBe(400);

    // Delete inactive banner & check AuditLog
    const deleted = await request(app)
      .delete(`/api/v1/admin/banners/${inactive.body.data.id}`)
      .set(auth);
    expect(deleted.status).toBe(200);
    expect(
      await prisma.auditLog.count({
        where: { actorId: adminId, action: 'BANNER_SAVE', entityId: first.body.data.id },
      }),
    ).toBeGreaterThanOrEqual(2);
    expect(
      await prisma.auditLog.count({
        where: { actorId: adminId, action: 'BANNER_DELETE', entityId: inactive.body.data.id },
      }),
    ).toBe(1);
  });

  it('updates and clears Category imageUrl with validation, store-config exposure and AuditLog', async () => {
    const auth = { Authorization: `Bearer ${adminToken}` };
    const imageUrl = 'https://res.cloudinary.com/demo/image/upload/tarot-archway.webp';

    const invalid = await request(app)
      .patch(`/api/v1/admin/categories/${tarotCategoryId}`)
      .set(auth)
      .send({ imageUrl: 'http://insecure.example.com/tarot.webp' });
    expect(invalid.status).toBe(400);

    const updated = await request(app)
      .patch(`/api/v1/admin/categories/${tarotCategoryId}`)
      .set(auth)
      .send({ imageUrl });
    expect(updated.status).toBe(200);
    expect(updated.body.data.imageUrl).toBe(imageUrl);

    const cfg = await request(app).get('/api/v1/store/config');
    expect(cfg.status).toBe(200);
    const tarot = (
      cfg.body.data.categories as Array<{
        id: string;
        code: string;
        imageUrl: string | null;
        productCount: number;
      }>
    ).find((c) => c.id === tarotCategoryId);
    expect(tarot?.imageUrl).toBe(imageUrl);
    expect(typeof tarot?.productCount).toBe('number');

    const cleared = await request(app)
      .patch(`/api/v1/admin/categories/${tarotCategoryId}`)
      .set(auth)
      .send({ imageUrl: null });
    expect(cleared.status).toBe(200);
    expect(cleared.body.data.imageUrl).toBeNull();
    expect(
      await prisma.auditLog.count({
        where: { actorId: adminId, action: 'CATEGORY_UPDATE', entityId: tarotCategoryId },
      }),
    ).toBeGreaterThanOrEqual(2);
  });

  it('signs admin media uploads into scoped folders and keeps default product scope backward compatible', async () => {
    const auth = { Authorization: `Bearer ${adminToken}` };
    const saved = {
      CLOUDINARY_CLOUD_NAME: env.CLOUDINARY_CLOUD_NAME,
      CLOUDINARY_API_KEY: env.CLOUDINARY_API_KEY,
      CLOUDINARY_API_SECRET: env.CLOUDINARY_API_SECRET,
    };
    Object.assign(env, {
      CLOUDINARY_CLOUD_NAME: 'test-cloud',
      CLOUDINARY_API_KEY: 'test-key',
      CLOUDINARY_API_SECRET: 'test-secret',
    });
    try {
      const def = await request(app)
        .post('/api/v1/admin/media/sign')
        .set(auth)
        .send({ mimeType: 'image/webp', sizeBytes: 2048 });
      expect(def.status).toBe(200);
      expect(def.body.data.params.folder).toBe('whispering/products');

      const bannerSign = await request(app)
        .post('/api/v1/admin/media/sign')
        .set(auth)
        .send({ mimeType: 'image/webp', sizeBytes: 4096, scope: 'banner' });
      expect(bannerSign.status).toBe(200);
      expect(bannerSign.body.data.params.folder).toBe('whispering/banners');

      const categorySign = await request(app)
        .post('/api/v1/admin/media/sign')
        .set(auth)
        .send({ mimeType: 'image/png', sizeBytes: 4096, scope: 'category' });
      expect(categorySign.status).toBe(200);
      expect(categorySign.body.data.params.folder).toBe('whispering/categories');

      const badVideo = await request(app)
        .post('/api/v1/admin/media/sign')
        .set(auth)
        .send({ mimeType: 'video/mp4', sizeBytes: 4096, scope: 'banner' });
      expect(badVideo.status).toBe(400);

      const badProductId = await request(app).post('/api/v1/admin/media/sign').set(auth).send({
        mimeType: 'image/png',
        sizeBytes: 4096,
        scope: 'category',
        productId: randomUUID(),
      });
      expect(badProductId.status).toBe(400);
    } finally {
      Object.assign(env, saved);
    }
  });

  it('blocks STAFF with 403 on admin banner, category and media sign endpoints', async () => {
    const auth = { Authorization: `Bearer ${staffToken}` };
    expect((await request(app).get('/api/v1/admin/banners').set(auth)).status).toBe(403);
    expect(
      (
        await request(app)
          .post('/api/v1/admin/banners')
          .set(auth)
          .send({ title: 'No', imageUrl: 'https://res.cloudinary.com/demo/image/upload/x.webp' })
      ).status,
    ).toBe(403);
    expect(
      (
        await request(app)
          .patch(`/api/v1/admin/categories/${tarotCategoryId}`)
          .set(auth)
          .send({ imageUrl: null })
      ).status,
    ).toBe(403);
    expect(
      (
        await request(app)
          .post('/api/v1/admin/media/sign')
          .set(auth)
          .send({ mimeType: 'image/webp', sizeBytes: 1024, scope: 'banner' })
      ).status,
    ).toBe(403);
  });
});
