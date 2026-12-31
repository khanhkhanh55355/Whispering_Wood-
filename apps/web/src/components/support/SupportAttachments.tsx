'use client';
import { classifySupportAttachment } from '@/features/support/messageLinks';
import { optimizeCloudinaryUrl } from '@/lib/media';

export function SupportAttachments({
  attachments,
  label,
}: {
  attachments?: string[] | null;
  label: string;
}) {
  if (!attachments?.length) return null;
  const multi = attachments.length > 1;

  return (
    <div className="ww-chat-media-grid" data-multi={multi ? 'true' : undefined}>
      {attachments.map((url, index) => {
        const kind = classifySupportAttachment(url);
        const itemLabel = `${label} ${index + 1}`;

        if (kind === 'image') {
          return (
            <a
              key={url}
              href={url}
              target="_blank"
              rel="noreferrer"
              className="ww-chat-media-item ww-chat-media-image"
              aria-label={itemLabel}
              title={itemLabel}
            >
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={optimizeCloudinaryUrl(url, 640)} alt={itemLabel} loading="lazy" decoding="async" />
            </a>
          );
        }

        if (kind === 'video') {
          return (
            <div key={url} className="ww-chat-media-item ww-chat-media-video">
              <video src={url} controls playsInline preload="metadata" aria-label={itemLabel} />
              <a href={url} target="_blank" rel="noreferrer" className="ww-chat-media-open">
                {itemLabel} ↗
              </a>
            </div>
          );
        }

        return (
          <a key={url} href={url} target="_blank" rel="noreferrer" className="ww-chat-media-fallback">
            {itemLabel} ↗
          </a>
        );
      })}
    </div>
  );
}
