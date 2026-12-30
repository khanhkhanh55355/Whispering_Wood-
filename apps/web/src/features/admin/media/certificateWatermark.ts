export const DEFAULT_CERTIFICATE_WATERMARK = 'WHISPERING WOODS · OFFICIAL PARTNER';
export const MAX_CERTIFICATE_IMAGE_EDGE = 1800;

export interface WatermarkLayout {
  width: number;
  height: number;
  fontSize: number;
  stepX: number;
  stepY: number;
  angleRad: number;
  footerFontSize: number;
}

export function computeWatermarkLayout(rawWidth: number, rawHeight: number): WatermarkLayout {
  const safeW = Math.max(1, Math.round(rawWidth));
  const safeH = Math.max(1, Math.round(rawHeight));
  const longest = Math.max(safeW, safeH);
  const scale = longest > MAX_CERTIFICATE_IMAGE_EDGE ? MAX_CERTIFICATE_IMAGE_EDGE / longest : 1;
  const width = Math.max(1, Math.round(safeW * scale));
  const height = Math.max(1, Math.round(safeH * scale));
  const minDim = Math.min(width, height);
  const fontSize = Math.round(Math.max(16, Math.min(34, minDim * 0.032)));
  const stepX = Math.round(fontSize * 20.5);
  const stepY = Math.round(fontSize * 6.4);
  const footerFontSize = Math.round(Math.max(12, Math.min(20, minDim * 0.02)));
  return {
    width,
    height,
    fontSize,
    stepX,
    stepY,
    angleRad: (-26 * Math.PI) / 180,
    footerFontSize,
  };
}

async function decodeImageSource(file: File): Promise<{
  source: CanvasImageSource;
  width: number;
  height: number;
  cleanup: () => void;
}> {
  if (typeof createImageBitmap === 'function') {
    const bitmap = await createImageBitmap(file);
    return {
      source: bitmap,
      width: bitmap.width,
      height: bitmap.height,
      cleanup: () => bitmap.close(),
    };
  }
  const objectUrl = URL.createObjectURL(file);
  const image = await new Promise<HTMLImageElement>((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error('Không thể đọc tệp ảnh chứng nhận.'));
    img.src = objectUrl;
  });
  return {
    source: image,
    width: image.naturalWidth || image.width,
    height: image.naturalHeight || image.height,
    cleanup: () => URL.revokeObjectURL(objectUrl),
  };
}

function canvasToBlob(canvas: HTMLCanvasElement, mimeType: string, quality: number): Promise<Blob | null> {
  return new Promise((resolve) => {
    canvas.toBlob((blob) => resolve(blob), mimeType, quality);
  });
}

function watermarkedFilename(originalName: string, mimeType: string): string {
  const base = originalName.replace(/\.[^/.]+$/, '').replace(/[^a-zA-Z0-9_-]+/g, '-') || 'certificate';
  const ext = mimeType === 'image/webp' ? 'webp' : 'jpg';
  return `${base}-watermarked.${ext}`;
}

export async function applyCertificateWatermark(
  file: File,
  text = DEFAULT_CERTIFICATE_WATERMARK,
): Promise<File> {
  const label = text.trim() || DEFAULT_CERTIFICATE_WATERMARK;
  if (typeof document === 'undefined') return file;

  if (document.fonts?.ready) {
    await Promise.race([
      document.fonts.ready.catch(() => undefined),
      new Promise((resolve) => window.setTimeout(resolve, 400)),
    ]);
  }

  const decoded = await decodeImageSource(file);
  try {
    const layout = computeWatermarkLayout(decoded.width, decoded.height);
    const canvas = document.createElement('canvas');
    canvas.width = layout.width;
    canvas.height = layout.height;
    const ctx = canvas.getContext('2d');
    if (!ctx) return file;

    ctx.drawImage(decoded.source, 0, 0, layout.width, layout.height);

    // Dual-pass diagonal tiled watermark so it remains legible on both bright paper and dark ink
    ctx.save();
    ctx.translate(layout.width / 2, layout.height / 2);
    ctx.rotate(layout.angleRad);
    ctx.font = `600 ${layout.fontSize}px "Philosopher", Georgia, serif`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.lineJoin = 'round';
    ctx.lineWidth = Math.max(1.2, layout.fontSize * 0.08);
    ctx.strokeStyle = 'rgba(15, 20, 25, 0.22)';
    ctx.fillStyle = 'rgba(234, 228, 215, 0.28)';

    const diagonal = Math.hypot(layout.width, layout.height);
    const cols = Math.ceil(diagonal / layout.stepX) + 1;
    const rows = Math.ceil(diagonal / layout.stepY) + 1;
    for (let row = -rows; row <= rows; row++) {
      const offsetX = row % 2 === 0 ? 0 : layout.stepX * 0.5;
      for (let col = -cols; col <= cols; col++) {
        const x = col * layout.stepX + offsetX;
        const y = row * layout.stepY;
        ctx.strokeText(label, x, y);
        ctx.fillText(label, x, y);
      }
    }
    ctx.restore();

    // Subtle bottom-right attribution badge burned into pixels
    ctx.save();
    ctx.font = `600 ${layout.footerFontSize}px "Philosopher", Georgia, serif`;
    const metrics = ctx.measureText(label);
    const padX = Math.round(layout.footerFontSize * 0.75);
    const padY = Math.round(layout.footerFontSize * 0.42);
    const boxW = Math.ceil(metrics.width) + padX * 2;
    const boxH = Math.ceil(layout.footerFontSize * 1.25) + padY * 2;
    const margin = Math.round(Math.max(12, Math.min(28, Math.min(layout.width, layout.height) * 0.025)));
    const boxX = Math.max(margin, layout.width - boxW - margin);
    const boxY = Math.max(margin, layout.height - boxH - margin);

    ctx.fillStyle = 'rgba(15, 20, 25, 0.58)';
    ctx.fillRect(boxX, boxY, boxW, boxH);
    ctx.strokeStyle = 'rgba(214, 188, 131, 0.55)';
    ctx.lineWidth = 1;
    ctx.strokeRect(boxX + 0.5, boxY + 0.5, boxW - 1, boxH - 1);
    ctx.fillStyle = 'rgba(234, 228, 215, 0.92)';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(label, boxX + boxW / 2, boxY + boxH / 2 + 1);
    ctx.restore();

    let blob = await canvasToBlob(canvas, 'image/webp', 0.92);
    let outputMime = 'image/webp';
    if (!blob || blob.type !== 'image/webp') {
      blob = await canvasToBlob(canvas, 'image/jpeg', 0.92);
      outputMime = 'image/jpeg';
    }
    if (!blob) return file;
    return new File([blob], watermarkedFilename(file.name, outputMime), {
      type: outputMime,
      lastModified: Date.now(),
    });
  } finally {
    decoded.cleanup();
  }
}
