/**
 * Inject responsive Cloudinary delivery transforms (`f_auto,q_auto,c_limit,w_<width>`)
 * for `res.cloudinary.com` image URLs while leaving local assets and non-Cloudinary URLs untouched.
 */
const CLOUDINARY_IMAGE_UPLOAD = /^(https:\/\/res\.cloudinary\.com\/[^/]+\/image\/upload\/)(.+)$/i;

export function optimizeCloudinaryUrl(url: string, width: number): string {
  if (!url || !Number.isFinite(width) || width <= 0) return url;
  const match = CLOUDINARY_IMAGE_UPLOAD.exec(url);
  if (!match) return url;
  const [, prefix, rest] = match;
  // Avoid duplicating transforms if already explicitly formatted.
  const firstSegment = rest.split('/')[0] ?? '';
  if (/(?:^|,)(?:f_auto|q_auto)(?:,|$)/.test(firstSegment)) {
    return url;
  }
  const safeWidth = Math.max(64, Math.min(2400, Math.round(width)));
  return `${prefix}f_auto,q_auto,c_limit,w_${safeWidth}/${rest}`;
}
