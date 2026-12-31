export type SupportBodyBlock =
  | { type: 'product'; title: string; price?: string; href: string }
  | { type: 'line'; parts: Array<{ type: 'text'; text: string } | { type: 'link'; label: string; href: string }> };

const PRODUCT_LINE_RE =
  /^(.+?)(?:\s*\(([\d.,\s]+(?:đ|VNĐ))\))?\s*[—–-]\s*(\/(?:san-pham|combo)\/[a-z0-9-]+)\s*$/i;
const INLINE_PATH_RE = /(\/(?:san-pham|combo)\/[a-z0-9-]+)/gi;

function safeCatalogHref(raw: string): string | null {
  const trimmed = raw.trim();
  if (!/^\/(?:san-pham|combo)\/[a-z0-9-]+$/i.test(trimmed)) return null;
  return trimmed.toLowerCase();
}

function slugToLabel(href: string): string {
  const slug = href.split('/').pop() ?? '';
  if (!slug) return href;
  return slug
    .split('-')
    .filter(Boolean)
    .map((word) => word.charAt(0).toUpperCase() + word.slice(1))
    .join(' ');
}

export function parseSupportMessage(body: string): SupportBodyBlock[] {
  const blocks: SupportBodyBlock[] = [];
  for (const rawLine of body.split(/\r?\n/)) {
    const productMatch = rawLine.trim().match(PRODUCT_LINE_RE);
    if (productMatch) {
      const href = safeCatalogHref(productMatch[3] ?? '');
      const title = (productMatch[1] ?? '').trim();
      const price = productMatch[2]?.trim() || undefined;
      if (href && title) {
        blocks.push({ type: 'product', title, price, href });
        continue;
      }
    }

    const parts: Array<{ type: 'text'; text: string } | { type: 'link'; label: string; href: string }> = [];
    let cursor = 0;
    for (const match of rawLine.matchAll(INLINE_PATH_RE)) {
      const matched = match[0];
      const index = match.index ?? 0;
      const prevChar = index > 0 ? rawLine[index - 1] : '';
      // Avoid matching inside full URLs or mid-word paths.
      if (prevChar && !/[\s([{:—–-]/.test(prevChar)) continue;
      const href = safeCatalogHref(matched);
      if (!href) continue;
      if (index > cursor) parts.push({ type: 'text', text: rawLine.slice(cursor, index) });
      parts.push({ type: 'link', label: slugToLabel(href), href });
      cursor = index + matched.length;
    }
    if (cursor < rawLine.length || parts.length === 0) {
      parts.push({ type: 'text', text: rawLine.slice(cursor) });
    }
    blocks.push({ type: 'line', parts });
  }
  return blocks;
}

export type SupportAttachmentKind = 'image' | 'video' | 'link';

export function classifySupportAttachment(url: string): SupportAttachmentKind {
  try {
    const parsed = new URL(url);
    if (parsed.protocol !== 'https:' || parsed.hostname !== 'res.cloudinary.com') return 'link';
    const path = parsed.pathname.toLowerCase();
    if (path.includes('/video/upload/') || /\.(?:mp4|webm)$/.test(path)) return 'video';
    if (path.includes('/image/upload/') || /\.(?:jpe?g|png|webp)$/.test(path)) return 'image';
    return 'link';
  } catch {
    return 'link';
  }
}

export function summarizeSupportPreview(body?: string | null): string {
  if (!body) return '';
  return body
    .split(/\r?\n/)
    .map((line) => {
      const match = line.trim().match(PRODUCT_LINE_RE);
      if (match) {
        const title = (match[1] ?? '').trim();
        const price = match[2]?.trim();
        return price ? `${title} · ${price}` : title;
      }
      return line.trim();
    })
    .filter(Boolean)
    .join(' — ');
}
