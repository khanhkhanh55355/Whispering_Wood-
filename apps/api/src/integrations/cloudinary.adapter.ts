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
