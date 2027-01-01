'use client';
import { useEffect, useMemo, useRef, useState } from 'react';
import { ChevronLeft, ChevronRight, X } from 'lucide-react';
import { useLocale } from '@/features/account/AppProviders';
import { classifySupportAttachment } from '@/features/support/messageLinks';
import { optimizeCloudinaryUrl } from '@/lib/media';
import { acquireBodyScrollLock } from '@/components/ui/Modal';

export function SupportAttachments({
  attachments,
  label,
}: {
  attachments?: string[] | null;
  label: string;
}) {
  const { t } = useLocale();
  const [activeImage, setActiveImage] = useState<number | null>(null);
  const dialogRef = useRef<HTMLDialogElement>(null);

  const items = useMemo(
    () =>
      (attachments ?? []).map((url, index) => ({
        url,
        kind: classifySupportAttachment(url),
        itemLabel: `${label} ${index + 1}`,
      })),
    [attachments, label],
  );

  const imageItems = useMemo(() => items.filter((item) => item.kind === 'image'), [items]);
  const currentImage = activeImage !== null ? imageItems[activeImage] ?? null : null;
  const lightboxOpen = Boolean(currentImage);

  useEffect(() => {
    const el = dialogRef.current;
    if (!el || !lightboxOpen) return;
    const previous = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    const releaseScroll = acquireBodyScrollLock();
    if (!el.open) el.showModal();
    return () => {
      if (el.open) el.close();
      releaseScroll();
      if (previous?.isConnected) previous.focus();
    };
  }, [lightboxOpen]);

  if (!items.length) return null;
  const multi = items.length > 1;

  const stepImage = (delta: number) => {
    if (activeImage === null || imageItems.length < 2) return;
    setActiveImage((activeImage + delta + imageItems.length) % imageItems.length);
  };

  return (
    <>
      <div className="ww-chat-media-grid" data-multi={multi ? 'true' : undefined}>
        {items.map((item) => {
          if (item.kind === 'image') {
            const imageIndex = imageItems.findIndex((entry) => entry.url === item.url);
            return (
              <button
                key={item.url}
                type="button"
                className="ww-chat-media-item ww-chat-media-image"
                aria-label={item.itemLabel}
                title={item.itemLabel}
                onClick={() => setActiveImage(imageIndex >= 0 ? imageIndex : 0)}
              >
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={optimizeCloudinaryUrl(item.url, 640)} alt={item.itemLabel} loading="lazy" decoding="async" />
              </button>
            );
          }

          if (item.kind === 'video') {
            return (
              <div key={item.url} className="ww-chat-media-item ww-chat-media-video">
                <video src={item.url} controls playsInline preload="metadata" aria-label={item.itemLabel} />
              </div>
            );
          }

          return (
            <a key={item.url} href={item.url} target="_blank" rel="noreferrer" className="ww-chat-media-fallback">
              {item.itemLabel} ↗
            </a>
          );
        })}
      </div>

      {currentImage && (
        <dialog
          ref={dialogRef}
          className="ww-chat-lightbox"
          aria-label={currentImage.itemLabel}
          onCancel={(event) => {
            event.preventDefault();
            setActiveImage(null);
          }}
          onClick={(event) => {
            if (event.target === dialogRef.current) setActiveImage(null);
          }}
          onKeyDown={(event) => {
            if (event.key === 'ArrowLeft') {
              event.preventDefault();
              stepImage(-1);
            } else if (event.key === 'ArrowRight') {
              event.preventDefault();
              stepImage(1);
            }
          }}
        >
          <div className="ww-chat-lightbox-frame">
            <div className="ww-chat-lightbox-bar">
              <span className="ww-chat-lightbox-caption tabular-nums">
                {imageItems.length > 1
                  ? `${label} ${(activeImage ?? 0) + 1} / ${imageItems.length}`
                  : currentImage.itemLabel}
              </span>
              <div className="ww-chat-lightbox-controls">
                {imageItems.length > 1 && (
                  <>
                    <button
                      type="button"
                      className="ww-chat-lightbox-btn"
                      aria-label={t('previous')}
                      onClick={() => stepImage(-1)}
                    >
                      <ChevronLeft size={18} aria-hidden="true" />
                    </button>
                    <button
                      type="button"
                      className="ww-chat-lightbox-btn"
                      aria-label={t('next')}
                      onClick={() => stepImage(1)}
                    >
                      <ChevronRight size={18} aria-hidden="true" />
                    </button>
                  </>
                )}
                <button
                  type="button"
                  className="ww-chat-lightbox-btn"
                  aria-label={t('close')}
                  title={t('close')}
                  onClick={() => setActiveImage(null)}
                >
                  <X size={18} aria-hidden="true" />
                </button>
              </div>
            </div>
            <div className="ww-chat-lightbox-stage">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src={optimizeCloudinaryUrl(currentImage.url, 1600)}
                alt={currentImage.itemLabel}
              />
            </div>
          </div>
        </dialog>
      )}
    </>
  );
}
