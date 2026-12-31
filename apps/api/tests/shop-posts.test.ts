import { randomUUID } from 'node:crypto';
import jwt from 'jsonwebtoken';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { User } from '@prisma/client';
import { createApp } from '../src/app';
import { env } from '../src/config/env';
import { prisma } from '../src/lib/prisma';
import { cleanupAuditLogs } from './helpers/audit-cleanup';

const suffix = randomUUID().slice(0, 8);
const app = createApp();
const cloudName = env.CLOUDINARY_CLOUD_NAME || 'demo';
const postImage = (name: string) =>
  `https://res.cloudinary.com/${cloudName}/image/upload/whispering/posts/${name}.webp`;

const userIds: string[] = [];
const postIds: string[] = [];
const bannerIds: string[] = [];
const voucherIds: string[] = [];

let admin: User;
let staff: User;
let member: User;
let activeVoucherId: string;
let expiredVoucherId: string;

const auth = (user: User) => ({
  Authorization: `Bearer ${jwt.sign({ tokenVersion: user.tokenVersion }, env.JWT_ACCESS_SECRET, {
    subject: user.id,
    expiresIn: '1h',
  })}`,
});

beforeAll(async () => {
  [admin, staff, member] = await Promise.all([
    prisma.user.create({
      data: {
        email: `post-admin-${suffix}@example.com`,
        fullName: 'Post Admin',
        role: 'ADMIN',
      },
    }),
    prisma.user.create({
      data: {
        email: `post-staff-${suffix}@example.com`,
        fullName: 'Post Staff',
        role: 'STAFF',
      },
    }),
    prisma.user.create({
      data: {
        email: `post-member-${suffix}@example.com`,
        fullName: 'Post Member',
        role: 'MEMBER',
      },
    }),
  ]);
  userIds.push(admin.id, staff.id, member.id);

  const now = Date.now();
  const [activeVoucher, expiredVoucher] = await Promise.all([
    prisma.voucher.create({
      data: {
        code: `NEWSACTIVE${suffix.toUpperCase()}`,
        discountType: 'PERCENT',
        discountValue: 5,
        maxDiscount: 50000,
        minOrderValue: 300000,
        startAt: new Date(now - 3600_000),
        endAt: new Date(now + 86400_000 * 7),
        isActive: true,
      },
    }),
    prisma.voucher.create({
      data: {
        code: `NEWSEXP${suffix.toUpperCase()}`,
        discountType: 'FIXED',
        discountValue: 20000,
        minOrderValue: 200000,
        startAt: new Date(now - 86400_000 * 5),
        endAt: new Date(now - 3600_000),
        isActive: true,
      },
    }),
  ]);
  activeVoucherId = activeVoucher.id;
  expiredVoucherId = expiredVoucher.id;
  voucherIds.push(activeVoucherId, expiredVoucherId);
});

afterAll(async () => {
  if (bannerIds.length) await prisma.banner.deleteMany({ where: { id: { in: bannerIds } } });
  if (postIds.length) await prisma.shopPost.deleteMany({ where: { id: { in: postIds } } });
  if (voucherIds.length) await prisma.voucher.deleteMany({ where: { id: { in: voucherIds } } });
  await cleanupAuditLogs({ actorId: { in: userIds } });
  if (userIds.length) await prisma.user.deleteMany({ where: { id: { in: userIds } } });
});

describe('shop posts & hero banner schedule', () => {
  it('enables PostgreSQL RLS on ShopPost and ShopPostTranslation', async () => {
    const rows = await prisma.$queryRaw<{ tablename: string; rowsecurity: boolean }[]>`
      SELECT tablename, rowsecurity
      FROM pg_tables
      WHERE schemaname = 'public' AND tablename IN ('ShopPost', 'ShopPostTranslation')
      ORDER BY tablename ASC
    `;
    expect(rows).toEqual([
      { tablename: 'ShopPost', rowsecurity: true },
      { tablename: 'ShopPostTranslation', rowsecurity: true },
    ]);
  });

  it('enforces ADMIN-only RBAC on /admin/posts', async () => {
    const unauth = await request(app).get('/api/v1/admin/posts');
    expect(unauth.status).toBe(401);

    const asMember = await request(app).get('/api/v1/admin/posts').set(auth(member));
    expect(asMember.status).toBe(403);

    const asStaff = await request(app).get('/api/v1/admin/posts').set(auth(staff));
    expect(asStaff.status).toBe(403);

    const asAdmin = await request(app).get('/api/v1/admin/posts').set(auth(admin));
    expect(asAdmin.status).toBe(200);
  });

  it('validates media signing for scope post (image only)', async () => {
    const videoRes = await request(app)
      .post('/api/v1/admin/media/sign')
      .set(auth(admin))
      .send({ scope: 'post', mimeType: 'video/mp4', sizeBytes: 1024 });
    expect(videoRes.status).toBe(400);

    const imageRes = await request(app)
      .post('/api/v1/admin/media/sign')
      .set(auth(admin))
      .send({ scope: 'post', mimeType: 'image/webp', sizeBytes: 1024 });
    if (env.CLOUDINARY_CLOUD_NAME && env.CLOUDINARY_API_KEY && env.CLOUDINARY_API_SECRET) {
      expect(imageRes.status).toBe(200);
      expect(imageRes.body.data.params.folder).toBe('whispering/posts');
    } else {
      expect(imageRes.status).toBe(503);
    }
  });

  it('supports draft slug editing, locks slug after publish, and syncs translations cleanly', async () => {
    const badDates = await request(app)
      .post('/api/v1/admin/posts')
      .set(auth(admin))
      .send({
        slug: `bad-dates-${suffix}`,
        type: 'SALE',
        status: 'DRAFT',
        startsAt: '2026-12-31T10:00:00.000Z',
        endsAt: '2026-12-30T10:00:00.000Z',
        translations: [{ locale: 'vi', title: 'Test', bodyMarkdown: 'Body' }],
      });
    expect(badDates.status).toBe(400);

    const created = await request(app)
      .post('/api/v1/admin/posts')
      .set(auth(admin))
      .send({
        slug: `draft-slug-${suffix}`,
        type: 'SALE',
        status: 'DRAFT',
        coverImageUrl: postImage(`cover-${suffix}`),
        voucherId: activeVoucherId,
        ctaLabel: 'Xem bộ bài sale',
        ctaUrl: '/san-pham?onSale=true',
        translations: [
          {
            locale: 'vi',
            title: 'Khuyến mãi Mùa Trăng',
            excerpt: 'Giảm giá đặc biệt cuối năm.',
            bodyMarkdown: '## Chi tiết\nNội dung khuyến mãi **Mùa Trăng**.',
          },
          {
            locale: 'en',
            title: 'Moonlight Sale',
            excerpt: 'Year-end special.',
            bodyMarkdown: '## Details\nMoonlight sale terms.',
          },
        ],
      });
    expect(created.status).toBe(201);
    const id = created.body.data.id as string;
    postIds.push(id);

    // Draft post is NOT visible publicly
    const pubDraft = await request(app).get(`/api/v1/posts/draft-slug-${suffix}`);
    expect(pubDraft.status).toBe(404);

    // Draft can rename slug & keep existing translations when translations omitted
    const renamed = await request(app)
      .patch(`/api/v1/admin/posts/${id}`)
      .set(auth(admin))
      .send({ slug: `moonlight-sale-${suffix}`, status: 'PUBLISHED' });
    expect(renamed.status).toBe(200);
    expect(renamed.body.data.slug).toBe(`moonlight-sale-${suffix}`);
    expect(renamed.body.data.publishedAt).toBeTruthy();
    expect(renamed.body.data.translations).toHaveLength(2);

    // Published post locks slug
    const lockCheck = await request(app)
      .patch(`/api/v1/admin/posts/${id}`)
      .set(auth(admin))
      .send({ slug: `changed-after-publish-${suffix}` });
    expect(lockCheck.status).toBe(409);
    expect(lockCheck.body.error.code).toBe('POST_SLUG_LOCKED');

    // Public detail returns English translation and active voucher
    const pubEn = await request(app).get(`/api/v1/posts/moonlight-sale-${suffix}?locale=en`);
    expect(pubEn.status).toBe(200);
    expect(pubEn.body.data.title).toBe('Moonlight Sale');
    expect(pubEn.body.data.contentLocale).toBe('en');
    expect(pubEn.body.data.voucher?.code).toBe(`NEWSACTIVE${suffix.toUpperCase()}`);

    // Sending translations without 'en' removes 'en' so locale=en falls back to 'vi'
    const dropEn = await request(app)
      .patch(`/api/v1/admin/posts/${id}`)
      .set(auth(admin))
      .send({
        translations: [
          {
            locale: 'vi',
            title: 'Khuyến mãi Mùa Trăng (Cập nhật)',
            excerpt: 'Giảm giá đặc biệt.',
            bodyMarkdown: 'Nội dung cập nhật.',
          },
        ],
      });
    expect(dropEn.status).toBe(200);
    expect(dropEn.body.data.translations).toHaveLength(1);

    const fallbackEn = await request(app).get(`/api/v1/posts/moonlight-sale-${suffix}?locale=en`);
    expect(fallbackEn.status).toBe(200);
    expect(fallbackEn.body.data.title).toBe('Khuyến mãi Mùa Trăng (Cập nhật)');
    expect(fallbackEn.body.data.contentLocale).toBe('vi');
  });

  it('orders public posts newest-first, hides future scheduled posts, keeps ENDED posts visible, and guards expired vouchers', async () => {
    const now = Date.now();
    const endedRes = await request(app)
      .post('/api/v1/admin/posts')
      .set(auth(admin))
      .send({
        slug: `ended-sale-${suffix}`,
        type: 'SALE',
        status: 'PUBLISHED',
        voucherId: expiredVoucherId,
        publishedAt: new Date(now - 86400_000 * 3).toISOString(),
        startsAt: new Date(now - 86400_000 * 3).toISOString(),
        endsAt: new Date(now - 3600_000).toISOString(),
        translations: [
          { locale: 'vi', title: 'Sale đã kết thúc', bodyMarkdown: 'Lịch sử chương trình cũ.' },
        ],
      });
    expect(endedRes.status).toBe(201);
    postIds.push(endedRes.body.data.id);

    const newerNoticeRes = await request(app)
      .post('/api/v1/admin/posts')
      .set(auth(admin))
      .send({
        slug: `holiday-notice-${suffix}`,
        type: 'NOTICE',
        status: 'PUBLISHED',
        publishedAt: new Date(now - 60_000).toISOString(),
        startsAt: new Date(now + 3600_000).toISOString(),
        endsAt: new Date(now + 86400_000 * 2).toISOString(),
        translations: [{ locale: 'vi', title: 'Thông báo lịch nghỉ lễ', bodyMarkdown: 'Nghỉ lễ.' }],
      });
    expect(newerNoticeRes.status).toBe(201);
    postIds.push(newerNoticeRes.body.data.id);

    const futureScheduledRes = await request(app)
      .post('/api/v1/admin/posts')
      .set(auth(admin))
      .send({
        slug: `future-post-${suffix}`,
        type: 'PRE_ORDER',
        status: 'PUBLISHED',
        publishedAt: new Date(now + 86400_000).toISOString(),
        translations: [{ locale: 'vi', title: 'Tin hẹn giờ tương lai', bodyMarkdown: 'Chưa mở.' }],
      });
    expect(futureScheduledRes.status).toBe(201);
    postIds.push(futureScheduledRes.body.data.id);

    // Future scheduled post is hidden
    const futureGet = await request(app).get(`/api/v1/posts/future-post-${suffix}`);
    expect(futureGet.status).toBe(404);

    // Ended post stays visible with campaignState ENDED and expired voucher hidden
    const endedGet = await request(app).get(`/api/v1/posts/ended-sale-${suffix}`);
    expect(endedGet.status).toBe(200);
    expect(endedGet.body.data.campaignState).toBe('ENDED');
    expect(endedGet.body.data.voucher).toBeNull();

    // Public list excludes bodyMarkdown, orders newest first, supports type filter
    const listRes = await request(app).get('/api/v1/posts?limit=50');
    expect(listRes.status).toBe(200);
    const slugs = (listRes.body.data as { slug: string }[]).map((p) => p.slug);
    expect(slugs).toContain(`holiday-notice-${suffix}`);
    expect(slugs).toContain(`ended-sale-${suffix}`);
    expect(slugs).not.toContain(`future-post-${suffix}`);
    expect(slugs.indexOf(`holiday-notice-${suffix}`)).toBeLessThan(
      slugs.indexOf(`ended-sale-${suffix}`),
    );
    expect(listRes.body.data[0].bodyMarkdown).toBeUndefined();

    const noticeOnly = await request(app).get('/api/v1/posts?type=NOTICE&limit=50');
    expect(noticeOnly.status).toBe(200);
    expect(
      (noticeOnly.body.data as { type: string }[]).every((item) => item.type === 'NOTICE'),
    ).toBe(true);
  });

  it('connects Hero Banners to ShopPost with endsAt auto-removal and deactivates banners on post delete', async () => {
    const now = Date.now();
    const postRes = await request(app)
      .post('/api/v1/admin/posts')
      .set(auth(admin))
      .send({
        slug: `hero-linked-${suffix}`,
        type: 'PRE_ORDER',
        status: 'PUBLISHED',
        publishedAt: new Date(now - 60_000).toISOString(),
        translations: [{ locale: 'vi', title: 'Đợt Pre-order mới', bodyMarkdown: 'Chi tiết.' }],
      });
    expect(postRes.status).toBe(201);
    const postId = postRes.body.data.id as string;
    postIds.push(postId);

    // Reject invalid schedule
    const badBanner = await request(app)
      .post('/api/v1/admin/banners')
      .set(auth(admin))
      .send({
        title: 'Bad schedule',
        imageUrl: postImage(`b-bad-${suffix}`),
        startsAt: new Date(now + 3600_000).toISOString(),
        endsAt: new Date(now + 1800_000).toISOString(),
      });
    expect(badBanner.status).toBe(400);

    // Active banner linked to post (linkUrl stored null, derived as /tin-tuc/<slug>)
    const activeBannerRes = await request(app)
      .post('/api/v1/admin/banners')
      .set(auth(admin))
      .send({
        title: 'Pre-order Hero Slide',
        description: 'Custom Hero Copy',
        imageUrl: postImage(`b-active-${suffix}`),
        postId,
        linkUrl: '/should-be-cleared-when-post-linked',
        startsAt: new Date(now - 60_000).toISOString(),
        endsAt: new Date(now + 86400_000).toISOString(),
        isActive: true,
      });
    expect(activeBannerRes.status).toBe(201);
    const activeBannerId = activeBannerRes.body.data.id as string;
    bannerIds.push(activeBannerId);
    expect(activeBannerRes.body.data.linkUrl).toBe(`/tin-tuc/hero-linked-${suffix}`);
    expect(activeBannerRes.body.data.postSlug).toBe(`hero-linked-${suffix}`);

    const rawActiveBanner = await prisma.banner.findUniqueOrThrow({
      where: { id: activeBannerId },
    });
    expect(rawActiveBanner.linkUrl).toBeNull();

    // Expired banner should be filtered out of /store/config
    const expiredBannerRes = await request(app)
      .post('/api/v1/admin/banners')
      .set(auth(admin))
      .send({
        title: 'Expired Hero Slide',
        imageUrl: postImage(`b-exp-${suffix}`),
        postId,
        startsAt: new Date(now - 86400_000 * 2).toISOString(),
        endsAt: new Date(now - 60_000).toISOString(),
        isActive: true,
      });
    expect(expiredBannerRes.status).toBe(201);
    const expiredBannerId = expiredBannerRes.body.data.id as string;
    bannerIds.push(expiredBannerId);

    const cfg1 = await request(app).get('/api/v1/store/config');
    expect(cfg1.status).toBe(200);
    const cfgBanners1 = cfg1.body.data.banners as {
      id: string;
      linkUrl: string;
      postSlug: string | null;
    }[];
    expect(cfgBanners1.some((b) => b.id === activeBannerId)).toBe(true);
    expect(cfgBanners1.some((b) => b.id === expiredBannerId)).toBe(false);
    expect(cfgBanners1.find((b) => b.id === activeBannerId)?.linkUrl).toBe(
      `/tin-tuc/hero-linked-${suffix}`,
    );

    // Moving post to ARCHIVED hides linked banner from /store/config
    await request(app)
      .patch(`/api/v1/admin/posts/${postId}`)
      .set(auth(admin))
      .send({ status: 'ARCHIVED' });
    const cfgArchived = await request(app).get('/api/v1/store/config');
    expect(
      (cfgArchived.body.data.banners as { id: string }[]).some((b) => b.id === activeBannerId),
    ).toBe(false);

    // Re-publish then DELETE post -> linked banner auto-deactivated with zero 404 link
    await request(app)
      .patch(`/api/v1/admin/posts/${postId}`)
      .set(auth(admin))
      .send({ status: 'PUBLISHED' });
    const delRes = await request(app).delete(`/api/v1/admin/posts/${postId}`).set(auth(admin));
    expect(delRes.status).toBe(200);

    const afterDeleteBanner = await prisma.banner.findUniqueOrThrow({
      where: { id: activeBannerId },
    });
    expect(afterDeleteBanner.isActive).toBe(false);
    expect(afterDeleteBanner.postId).toBeNull();
    expect(afterDeleteBanner.linkUrl).toBeNull();

    const cfgAfterDel = await request(app).get('/api/v1/store/config');
    expect(
      (cfgAfterDel.body.data.banners as { id: string }[]).some((b) => b.id === activeBannerId),
    ).toBe(false);
  });

  it('auto-generates unique slugs from Vietnamese titles and filters products by curated slugs group', async () => {
    const title = `Ưu đãi Đêm Rừng ${suffix}`;
    const first = await request(app)
      .post('/api/v1/admin/posts')
      .set(auth(admin))
      .send({
        type: 'SALE',
        status: 'PUBLISHED',
        translations: [{ locale: 'vi', title, bodyMarkdown: 'Nội dung 1' }],
      });
    expect(first.status).toBe(201);
    postIds.push(first.body.data.id);
    expect(first.body.data.slug).toBe(`uu-dai-dem-rung-${suffix}`);

    const second = await request(app)
      .post('/api/v1/admin/posts')
      .set(auth(admin))
      .send({
        type: 'SALE',
        status: 'DRAFT',
        translations: [{ locale: 'vi', title, bodyMarkdown: 'Nội dung 2' }],
      });
    expect(second.status).toBe(201);
    postIds.push(second.body.data.id);
    expect(second.body.data.slug).toBe(`uu-dai-dem-rung-${suffix}-2`);

    // Filter products by slugs group
    const cat = await prisma.category.upsert({
      where: { code: 'TAROT' },
      create: { code: 'TAROT', slug: 'tarot' },
      update: {},
    });
    const [p1, p2, p3] = await Promise.all([
      prisma.product.create({
        data: {
          categoryId: cat.id,
          slug: `curated-a-${suffix}`,
          titleVi: 'Curated A',
          titleEn: 'Curated A',
          isPublished: true,
          variants: {
            create: {
              sku: `CUR-A-${suffix}`,
              slug: 'std',
              nameVi: 'Standard',
              price: 500000,
              stockQuantity: 5,
            },
          },
        },
      }),
      prisma.product.create({
        data: {
          categoryId: cat.id,
          slug: `curated-b-${suffix}`,
          titleVi: 'Curated B',
          titleEn: 'Curated B',
          isPublished: true,
          variants: {
            create: {
              sku: `CUR-B-${suffix}`,
              slug: 'std',
              nameVi: 'Standard',
              price: 500000,
              stockQuantity: 5,
            },
          },
        },
      }),
      prisma.product.create({
        data: {
          categoryId: cat.id,
          slug: `curated-c-${suffix}`,
          titleVi: 'Curated C',
          titleEn: 'Curated C',
          isPublished: true,
          variants: {
            create: {
              sku: `CUR-C-${suffix}`,
              slug: 'std',
              nameVi: 'Standard',
              price: 500000,
              stockQuantity: 5,
            },
          },
        },
      }),
    ]);
    try {
      const grouped = await request(app).get(
        `/api/v1/products?slugs=curated-a-${suffix},curated-b-${suffix}`,
      );
      expect(grouped.status).toBe(200);
      const returnedSlugs = (grouped.body.data as { slug: string }[])
        .map((item) => item.slug)
        .sort();
      expect(returnedSlugs).toEqual([`curated-a-${suffix}`, `curated-b-${suffix}`]);
    } finally {
      await prisma.product.deleteMany({ where: { id: { in: [p1.id, p2.id, p3.id] } } });
    }
  });
});
