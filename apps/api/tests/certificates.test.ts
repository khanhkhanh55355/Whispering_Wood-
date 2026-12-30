import { randomUUID } from 'node:crypto';
import jwt from 'jsonwebtoken';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { User } from '@prisma/client';
import { createApp } from '../src/app';
import { env } from '../src/config/env';
import { prisma } from '../src/lib/prisma';
import { cleanupAuditLogs } from './helpers/audit-cleanup';

const suffix = randomUUID();
const app = createApp();
const cloudName = env.CLOUDINARY_CLOUD_NAME || 'demo';
const certImage = (name: string) =>
  `https://res.cloudinary.com/${cloudName}/image/upload/whispering/certificates/${name}.webp`;

const userIds: string[] = [];
const studioIds: string[] = [];
const productIds: string[] = [];
const certificateIds: string[] = [];

let admin: User;
let staff: User;
let member: User;
let categoryId: string;
let activeStudio: { id: string; slug: string; name: string };
let archivedStudio: { id: string; slug: string; name: string };
let studioProductSlug: string;

const auth = (user: User) => ({
  Authorization: `Bearer ${jwt.sign({ tokenVersion: user.tokenVersion }, env.JWT_ACCESS_SECRET, {
    subject: user.id,
    expiresIn: '1h',
  })}`,
});

beforeAll(async () => {
  const category = await prisma.category.upsert({
    where: { code: 'TAROT' },
    create: { code: 'TAROT', slug: 'tarot' },
    update: {},
  });
  categoryId = category.id;

  [admin, staff, member] = await Promise.all([
    prisma.user.create({
      data: {
        email: `cert-admin-${suffix}@example.com`,
        fullName: 'Cert Admin',
        role: 'ADMIN',
      },
    }),
    prisma.user.create({
      data: {
        email: `cert-staff-${suffix}@example.com`,
        fullName: 'Cert Staff',
        role: 'STAFF',
      },
    }),
    prisma.user.create({
      data: {
        email: `cert-member-${suffix}@example.com`,
        fullName: 'Cert Member',
        role: 'MEMBER',
      },
    }),
  ]);
  userIds.push(admin.id, staff.id, member.id);

  activeStudio = await prisma.studio.create({
    data: {
      slug: `cert-studio-${suffix}`,
      name: `Arcana Studio ${suffix.slice(0, 6)}`,
      isActive: true,
    },
  });
  archivedStudio = await prisma.studio.create({
    data: {
      slug: `cert-archived-${suffix}`,
      name: `Archived Studio ${suffix.slice(0, 6)}`,
      isActive: false,
    },
  });
  studioIds.push(activeStudio.id, archivedStudio.id);

  studioProductSlug = `cert-deck-${suffix}`;
  const product = await prisma.product.create({
    data: {
      categoryId,
      studioId: activeStudio.id,
      slug: studioProductSlug,
      titleVi: 'Bộ bài Chứng nhận',
      titleEn: 'Certified Deck',
      isPublished: true,
      variants: {
        create: {
          sku: `CERT-SKU-${suffix.slice(0, 8)}`,
          slug: 'standard',
          nameVi: 'Standard',
          price: 850000,
          stockQuantity: 3,
        },
      },
      media: {
        create: [
          {
            mediaType: 'IMAGE',
            publicId: `cert-prod-${suffix}-1`,
            url: certImage(`prod-${suffix}-1`),
            role: 'COVER',
          },
          {
            mediaType: 'IMAGE',
            publicId: `cert-prod-${suffix}-2`,
            url: certImage(`prod-${suffix}-2`),
            role: 'GALLERY',
          },
          {
            mediaType: 'IMAGE',
            publicId: `cert-prod-${suffix}-3`,
            url: certImage(`prod-${suffix}-3`),
            role: 'GALLERY',
          },
        ],
      },
    },
  });
  productIds.push(product.id);
});

afterAll(async () => {
  await cleanupAuditLogs({
    OR: [
      ...(userIds.length ? [{ actorId: { in: userIds } }] : []),
      ...(certificateIds.length ? [{ entityId: { in: certificateIds } }] : []),
    ],
  });
  if (certificateIds.length) {
    await prisma.studioCertificate.deleteMany({ where: { id: { in: certificateIds } } });
  }
  if (productIds.length) {
    await prisma.product.deleteMany({ where: { id: { in: productIds } } });
  }
  if (studioIds.length) {
    await prisma.studio.deleteMany({ where: { id: { in: studioIds } } });
  }
  if (userIds.length) {
    await prisma.user.deleteMany({ where: { id: { in: userIds } } });
  }
});

describe('studio certificates API', () => {
  it('enforces ADMIN-only RBAC on admin certificate endpoints', async () => {
    const payload = {
      partnerName: 'Unauthorized Studio',
      title: 'Cert',
      imageUrl: certImage('unauth'),
    };
    expect((await request(app).get('/api/v1/admin/certificates')).status).toBe(401);
    expect((await request(app).post('/api/v1/admin/certificates').send(payload)).status).toBe(401);
    expect((await request(app).get('/api/v1/admin/certificates').set(auth(member))).status).toBe(
      403,
    );
    expect(
      (await request(app).post('/api/v1/admin/certificates').set(auth(staff)).send(payload)).status,
    ).toBe(403);
  });

  it('validates cloudinaryUrl, issuedDate, studioId, and certificate media sign scope', async () => {
    const badUrl = await request(app).post('/api/v1/admin/certificates').set(auth(admin)).send({
      partnerName: 'Bad Url Studio',
      title: 'Bad Url',
      imageUrl: 'https://evil.example/cert.png',
    });
    expect(badUrl.status).toBe(400);

    const svgUrl = await request(app)
      .post('/api/v1/admin/certificates')
      .set(auth(admin))
      .send({
        partnerName: 'Svg Studio',
        title: 'Svg Cert',
        imageUrl: `https://res.cloudinary.com/${cloudName}/image/upload/whispering/certificates/x.svg`,
      });
    expect(svgUrl.status).toBe(400);

    const badDate = await request(app)
      .post('/api/v1/admin/certificates')
      .set(auth(admin))
      .send({
        partnerName: 'Bad Date Studio',
        title: 'Bad Date',
        imageUrl: certImage('bad-date'),
        issuedDate: 'not-a-date',
      });
    expect(badDate.status).toBe(400);

    const missingStudio = await request(app)
      .post('/api/v1/admin/certificates')
      .set(auth(admin))
      .send({
        studioId: randomUUID(),
        partnerName: 'Missing Studio',
        title: 'Missing Studio Cert',
        imageUrl: certImage('missing-studio'),
      });
    expect(missingStudio.status).toBe(404);
    expect(missingStudio.body.error.code).toBe('STUDIO_NOT_FOUND');

    const videoSign = await request(app)
      .post('/api/v1/admin/media/sign')
      .set(auth(admin))
      .send({ scope: 'certificate', mimeType: 'video/mp4', sizeBytes: 1024 });
    expect(videoSign.status).toBe(400);

    const imageSign = await request(app)
      .post('/api/v1/admin/media/sign')
      .set(auth(admin))
      .send({ scope: 'certificate', mimeType: 'image/webp', sizeBytes: 2048 });
    if (env.CLOUDINARY_CLOUD_NAME && env.CLOUDINARY_API_KEY && env.CLOUDINARY_API_SECRET) {
      expect(imageSign.status).toBe(200);
      expect(imageSign.body.data.params.folder).toBe('whispering/certificates');
    } else {
      expect(imageSign.status).toBe(503);
      expect(imageSign.body.error.code).toBe('MEDIA_NOT_CONFIGURED');
    }
  });

  it('supports CRUD, audit logs, public filtering, cache invalidation, and PDP studioCertificates', async () => {
    const first = await request(app)
      .post('/api/v1/admin/certificates')
      .set(auth(admin))
      .send({
        studioId: activeStudio.id,
        partnerName: activeStudio.name,
        title: 'Chứng nhận Đại lý Ủy quyền 2026',
        description: 'Đối tác phân phối chính thức tại Việt Nam.',
        translations: {
          en: {
            title: 'Official Authorized Partner 2026',
            description: 'Official distribution partner in Vietnam.',
          },
          zh: { title: '2026 官方授权合作伙伴' },
          ko: { title: '2026 공식 파트너 인증' },
        },
        imageUrl: certImage('cert-1'),
        issuedDate: '2026-01-15',
        sortOrder: 1,
        isActive: true,
      });
    expect(first.status).toBe(201);
    const firstId = first.body.data.id as string;
    certificateIds.push(firstId);
    expect(first.body.data.studio.slug).toBe(activeStudio.slug);

    const hidden = await request(app)
      .post('/api/v1/admin/certificates')
      .set(auth(admin))
      .send({
        studioId: activeStudio.id,
        partnerName: activeStudio.name,
        title: 'Chứng nhận nháp',
        imageUrl: certImage('cert-hidden'),
        sortOrder: 0,
        isActive: false,
      });
    expect(hidden.status).toBe(201);
    const hiddenId = hidden.body.data.id as string;
    certificateIds.push(hiddenId);

    const archived = await request(app)
      .post('/api/v1/admin/certificates')
      .set(auth(admin))
      .send({
        studioId: archivedStudio.id,
        partnerName: archivedStudio.name,
        title: 'Chứng nhận Studio lưu trữ',
        imageUrl: certImage('cert-archived'),
        sortOrder: 2,
        isActive: true,
      });
    expect(archived.status).toBe(201);
    const archivedId = archived.body.data.id as string;
    certificateIds.push(archivedId);

    // Public list returns only active certificates, sets Cache-Control, hides inactive studio link
    const publicList = await request(app).get('/api/v1/certificates');
    expect(publicList.status).toBe(200);
    expect(publicList.headers['cache-control']).toContain('public');
    const items = publicList.body.data as Array<{
      id: string;
      partnerName: string;
      studio: { slug: string; productCount: number } | null;
    }>;
    expect(items.some((c) => c.id === firstId)).toBe(true);
    expect(items.some((c) => c.id === hiddenId)).toBe(false);
    const activeItem = items.find((c) => c.id === firstId)!;
    expect(activeItem.studio?.slug).toBe(activeStudio.slug);
    expect(activeItem.studio?.productCount).toBe(1);
    const archivedItem = items.find((c) => c.id === archivedId)!;
    expect(archivedItem.studio).toBeNull();

    // Filter public certificates by studio slug and UUID
    const bySlug = await request(app).get(`/api/v1/certificates?studio=${activeStudio.slug}`);
    expect(bySlug.status).toBe(200);
    expect((bySlug.body.data as Array<{ id: string }>).map((c) => c.id)).toEqual([firstId]);

    const byUuid = await request(app).get(`/api/v1/certificates?studio=${activeStudio.id}`);
    expect(byUuid.status).toBe(200);
    expect((byUuid.body.data as Array<{ id: string }>).map((c) => c.id)).toEqual([firstId]);

    // PDP returns active studioCertificates for the product's studio
    const pdp = await request(app).get(`/api/v1/products/${studioProductSlug}`);
    expect(pdp.status).toBe(200);
    expect(pdp.body.data.studioCertificates).toHaveLength(1);
    expect(pdp.body.data.studioCertificates[0].id).toBe(firstId);

    // Admin list & detail include hidden records
    const adminList = await request(app)
      .get('/api/v1/admin/certificates?page=1&limit=100')
      .set(auth(admin));
    expect(adminList.status).toBe(200);
    const adminIds = (adminList.body.data as Array<{ id: string }>).map((c) => c.id);
    expect(adminIds).toContain(firstId);
    expect(adminIds).toContain(hiddenId);

    const detail = await request(app).get(`/api/v1/admin/certificates/${firstId}`).set(auth(admin));
    expect(detail.status).toBe(200);
    expect(detail.body.data.id).toBe(firstId);

    // Patch updates title and invalidates public catalog cache immediately
    const patched = await request(app)
      .patch(`/api/v1/admin/certificates/${firstId}`)
      .set(auth(admin))
      .send({ title: 'Chứng nhận Cập nhật 2026', isActive: false });
    expect(patched.status).toBe(200);
    expect(patched.body.data.title).toBe('Chứng nhận Cập nhật 2026');

    const afterDisable = await request(app).get(`/api/v1/certificates?studio=${activeStudio.slug}`);
    expect(afterDisable.status).toBe(200);
    expect(afterDisable.body.data).toEqual([]);

    const pdpAfterDisable = await request(app).get(`/api/v1/products/${studioProductSlug}`);
    expect(pdpAfterDisable.status).toBe(200);
    expect(pdpAfterDisable.body.data.studioCertificates).toEqual([]);

    // Delete removes certificate and writes AuditLog
    const deleted = await request(app)
      .delete(`/api/v1/admin/certificates/${firstId}`)
      .set(auth(admin));
    expect(deleted.status).toBe(200);

    const logs = await prisma.auditLog.findMany({
      where: { entityType: 'StudioCertificate', entityId: firstId },
      orderBy: { createdAt: 'asc' },
    });
    expect(logs.map((l) => l.action)).toEqual([
      'CERTIFICATE_CREATE',
      'CERTIFICATE_UPDATE',
      'CERTIFICATE_DELETE',
    ]);
  });
});
