import type { Prisma } from '@prisma/client';
import { prisma } from '../lib/prisma';
import { logger } from '../lib/logger';
import type { MediaSigner } from './ports';
import { createHash, randomUUID } from 'node:crypto';
import { env } from '../config/env';
import { AppError } from '../lib/errors';
function signMediaUploadImpl(folder: string, mimeType: string, declaredSizeBytes: number) {
  if (!env.CLOUDINARY_CLOUD_NAME || !env.CLOUDINARY_API_KEY || !env.CLOUDINARY_API_SECRET)
    throw new AppError(503, 'MEDIA_NOT_CONFIGURED', 'Dịch vụ ảnh chưa được cấu hình.');
  const resourceType = mimeType.startsWith('video/') ? 'video' : 'image';
  const timestamp = Math.floor(Date.now() / 1000);
  const params = {
    folder,
    public_id: randomUUID(),
    overwrite: false,
    allowed_formats: resourceType === 'image' ? 'jpg,jpeg,png,webp' : 'mp4,webm',
    timestamp,
    ...(folder.startsWith('whispering/tickets/') || folder.startsWith('whispering/reviews/')
      ? { tags: 'pending_upload' }
      : {}),
    ...(env.CLOUDINARY_UPLOAD_PRESET ? { upload_preset: env.CLOUDINARY_UPLOAD_PRESET } : {}),
  };
  const input = Object.entries(params)
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([key, value]) => `${key}=${value}`)
    .join('&');
  return {
    uploadUrl: `https://api.cloudinary.com/v1_1/${encodeURIComponent(env.CLOUDINARY_CLOUD_NAME)}/${resourceType}/upload`,
    resourceType,
    cloudName: env.CLOUDINARY_CLOUD_NAME,
    apiKey: env.CLOUDINARY_API_KEY,
    params,
    signature: createHash('sha1')
      .update(input + env.CLOUDINARY_API_SECRET)
      .digest('hex'),
    expiresAt: new Date((timestamp + 3600) * 1000).toISOString(),
    declaredSizeBytes,
  };
}

export const cloudinaryMediaSigner = {
  signUpload: signMediaUploadImpl,
} satisfies MediaSigner;
export const signMediaUpload: typeof signMediaUploadImpl = (...args) =>
  cloudinaryMediaSigner.signUpload(...args);

const configured = () =>
  Boolean(env.CLOUDINARY_CLOUD_NAME && env.CLOUDINARY_API_KEY && env.CLOUDINARY_API_SECRET);
async function cloudinaryRequest(path: string, init?: RequestInit) {
  const response = await fetch(
    `https://api.cloudinary.com/v1_1/${encodeURIComponent(env.CLOUDINARY_CLOUD_NAME!)}/${path}`,
    {
      ...init,
      headers: {
        Authorization: `Basic ${Buffer.from(`${env.CLOUDINARY_API_KEY}:${env.CLOUDINARY_API_SECRET}`).toString('base64')}`,
        ...init?.headers,
      },
      signal: AbortSignal.timeout(10000),
    },
  );
  if (!response.ok) throw new AppError(502, 'MEDIA_PROVIDER_FAILED', 'Không thể cập nhật media.');
  return response.json();
}
export function cloudinaryAsset(url: string) {
  try {
    const parsed = new URL(url);
    if (parsed.hostname !== 'res.cloudinary.com') return null;
    const path = decodeURIComponent(parsed.pathname);
    const match = path.match(
      /^\/([^/]+)\/(image|video)\/upload\/(?:.*\/)?(whispering\/(?:tickets|reviews)\/.+)$/,
    );
    if (!match || match[1] !== env.CLOUDINARY_CLOUD_NAME) return null;
    return { resourceType: match[2]!, publicId: match[3]!.replace(/\.[^/.]+$/, '') };
  } catch {
    return null;
  }
}
// Permanent reference written atomically with the message/review, before tag confirmation.
export async function rememberCloudinaryAssets(tx: Prisma.TransactionClient, urls: string[]) {
  const assets = urls.flatMap((url) => {
    const asset = cloudinaryAsset(url);
    return asset
      ? [{ assetKey: `${env.CLOUDINARY_CLOUD_NAME}/${asset.resourceType}/${asset.publicId}` }]
      : [];
  });
  if (!assets.length) return;
  await tx.$queryRaw`SELECT pg_advisory_xact_lock(482016120)::text`;
  await tx.cloudinaryEvidence.createMany({ data: assets, skipDuplicates: true });
}
export function confirmCloudinaryAssets(urls: string[]) {
  if (!configured()) return;
  // DB commit has completed. Failure leaves pending_upload in place; the reference guard still protects it.
  setImmediate(() => {
    void Promise.all(
      urls.map(async (url) => {
        const asset = cloudinaryAsset(url);
        if (!asset) return;
        const params: Record<string, string> = {
          command: 'remove',
          tag: 'pending_upload',
          public_ids: asset.publicId,
          timestamp: String(Math.floor(Date.now() / 1000)),
        };
        const signature = createHash('sha1')
          .update(
            Object.entries(params)
              .sort(([a], [b]) => a.localeCompare(b))
              .map(([k, v]) => `${k}=${v}`)
              .join('&') + env.CLOUDINARY_API_SECRET,
          )
          .digest('hex');
        await cloudinaryRequest(`${asset.resourceType}/tags`, {
          method: 'POST',
          body: new URLSearchParams({ ...params, api_key: env.CLOUDINARY_API_KEY!, signature }),
        });
      }),
    ).catch(() => logger.error('media_confirm_failed'));
  });
}
export async function cleanupPendingCloudinaryAssets(now = new Date()) {
  if (!configured()) return 0;
  let removed = 0;
  for (const resourceType of ['image', 'video']) {
    let cursor: string | undefined;
    do {
      const query = new URLSearchParams({
        max_results: '100',
        tags: 'true',
        ...(cursor ? { next_cursor: cursor } : {}),
      });
      const page = (await cloudinaryRequest(
        `resources/${resourceType}/tags/pending_upload?${query}`,
      )) as {
        resources: { public_id: string; created_at: string; tags?: string[] }[];
        next_cursor?: string;
      };
      for (const asset of page.resources) {
        if (
          !/^whispering\/(tickets|reviews)\//.test(asset.public_id) ||
          !asset.tags?.includes('pending_upload') ||
          !(new Date(asset.created_at).getTime() < now.getTime() - 24 * 3600_000)
        )
          continue;
        await prisma.$transaction(
          async (tx) => {
            // Evidence writers take the same lock. Never delete by tag or prefix in bulk.
            await tx.$queryRaw`SELECT pg_advisory_xact_lock(482016120)::text`;
            const assetKey = `${env.CLOUDINARY_CLOUD_NAME}/${resourceType}/${asset.public_id}`;
            if (await tx.cloudinaryEvidence.findUnique({ where: { assetKey } })) return;
            const [messages, reviews] = await Promise.all([
              tx.supportMessage.findMany({ where: {}, select: { attachments: true } }),
              tx.review.findMany({ where: {}, select: { mediaUrls: true } }),
            ]);
            const urls = [
              ...messages.flatMap((m) =>
                Array.isArray(m.attachments)
                  ? m.attachments.filter((v): v is string => typeof v === 'string')
                  : [],
              ),
              ...reviews.flatMap((r) =>
                Array.isArray(r.mediaUrls)
                  ? r.mediaUrls.filter((v): v is string => typeof v === 'string')
                  : [],
              ),
            ];
            if (
              urls.some((url) => {
                const ref = cloudinaryAsset(url);
                return ref?.resourceType === resourceType && ref.publicId === asset.public_id;
              })
            ) {
              await tx.cloudinaryEvidence.create({ data: { assetKey } });
              return;
            }
            const body = new URLSearchParams({ 'public_ids[]': asset.public_id });
            await cloudinaryRequest(`resources/${resourceType}/upload`, { method: 'DELETE', body });
            removed++;
          },
          { timeout: 20000 },
        );
      }
      cursor = page.next_cursor;
    } while (cursor);
  }
  return removed;
}
