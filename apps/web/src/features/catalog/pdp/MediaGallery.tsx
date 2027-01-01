"use client";
import { useEffect, useRef, useState } from "react";
import { ChevronLeft, ChevronRight, Expand, X } from "lucide-react";
import { useLocale } from "@/features/account/AppProviders";
import type { ProductMedia } from "@/types/catalog.types";
import { ProgressiveImage } from "@/components/ui/ProgressiveImage";
import { acquireBodyScrollLock, trapFocusInContainer } from "@/components/ui/Modal";

export function MediaGallery({ media, title }: { media: ProductMedia[]; title: string }) {
  const [selected, setSelected] = useState(0);
  const [zoomed, setZoomed] = useState(false);
  const [lightboxOpen, setLightboxOpen] = useState(false);
  const lightboxRef = useRef<HTMLDivElement>(null);
  const closeBtnRef = useRef<HTMLButtonElement>(null);
  const { t } = useLocale();
  const safeIndex = selected < media.length ? selected : 0;
  const item = media[safeIndex] ?? media[0];
  const isImage = item?.mediaType !== "VIDEO";

  useEffect(() => {
    if (!lightboxOpen) return;
    const previous = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    const releaseScroll = acquireBodyScrollLock();
    closeBtnRef.current?.focus();
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setLightboxOpen(false);
      else if (e.key === "Tab") trapFocusInContainer(lightboxRef.current, e);
      else if (e.key === "ArrowRight" && media.length > 1)
        setSelected((i) => (i + 1) % media.length);
      else if (e.key === "ArrowLeft" && media.length > 1)
        setSelected((i) => (i - 1 + media.length) % media.length);
    };
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("keydown", onKey);
      releaseScroll();
      if (previous?.isConnected) previous.focus();
    };
  }, [lightboxOpen, media.length]);

  const updateOrigin = (event: React.MouseEvent<HTMLDivElement>) => {
    const rect = event.currentTarget.getBoundingClientRect();
    const x = Math.max(
      0,
      Math.min(100, ((event.clientX - rect.left) / Math.max(1, rect.width)) * 100),
    );
    const y = Math.max(
      0,
      Math.min(100, ((event.clientY - rect.top) / Math.max(1, rect.height)) * 100),
    );
    event.currentTarget.style.setProperty("--zx", `${x.toFixed(1)}%`);
    event.currentTarget.style.setProperty("--zy", `${y.toFixed(1)}%`);
  };

  return (
    <div className="ww-pdp-gallery">
      <div
        data-theme="dark"
        data-zoomable={isImage ? "true" : undefined}
        data-zoomed={isImage && zoomed ? "true" : undefined}
        className="ww-gallery-main ww-media-frame"
        onPointerEnter={(event) => {
          if (!isImage || event.pointerType !== "mouse") return;
          updateOrigin(event);
          setZoomed(true);
        }}
        onPointerMove={(event) => {
          if (!isImage || event.pointerType !== "mouse") return;
          updateOrigin(event);
          if (!zoomed) setZoomed(true);
        }}
        onPointerLeave={(event) => {
          if (event.pointerType === "mouse") setZoomed(false);
        }}
        onClick={(event) => {
          if (!isImage) return;
          updateOrigin(event);
          setZoomed((current) => !current);
        }}
      >
        {item?.mediaType === "VIDEO" ? (
          <video
            key={item.url}
            src={item.url}
            controls
            preload="metadata"
            aria-label={t("flipVideo")}
          />
        ) : (
          <>
            <ProgressiveImage
              key={item?.url ?? "placeholder"}
              className="ww-gallery-img"
              src={item?.url ?? "/assets/placeholders/deck-placeholder.png"}
              cloudinaryWidth={1280}
              alt={`${title} · ${safeIndex + 1}`}
              width={600}
              height={680}
              loading="eager"
              fetchPriority="high"
            />
            <span className="ww-gallery-zoom-hint" aria-hidden="true">
              {t("hoverToZoom")}
            </span>
          </>
        )}
        {media.length > 0 && (
          <button
            type="button"
            className="ww-lightbox-trigger"
            aria-label={t("openLightbox")}
            onClick={(e) => {
              e.stopPropagation();
              setZoomed(false);
              setLightboxOpen(true);
            }}
          >
            <Expand size={16} aria-hidden="true" />
          </button>
        )}
      </div>
      <div className="ww-thumbnails">
        {media.map((m, index) => (
          <button
            data-theme="dark"
            className="ww-thumbnail"
            key={m.id}
            aria-label={`${m.mediaType === "VIDEO" ? t("flipVideo") : t("image")} ${index + 1}`}
            aria-pressed={index === safeIndex}
            onClick={() => {
              setSelected(index);
              setZoomed(false);
            }}
          >
            {m.mediaType === "VIDEO" ? (
              <span>▶</span>
            ) : (
              <ProgressiveImage
                src={m.url}
                cloudinaryWidth={160}
                alt=""
                width={72}
                height={88}
                loading="lazy"
              />
            )}
          </button>
        ))}
      </div>

      {lightboxOpen && (
        <div
          ref={lightboxRef}
          className="ww-lightbox-backdrop"
          role="dialog"
          aria-modal="true"
          aria-label={title}
          onClick={(e) => {
            if (e.target === e.currentTarget) setLightboxOpen(false);
          }}
        >
          <div className="ww-lightbox-stage" data-theme="dark">
            <button
              ref={closeBtnRef}
              type="button"
              className="ww-lightbox-close"
              aria-label={t("close")}
              onClick={() => setLightboxOpen(false)}
            >
              <X size={20} aria-hidden="true" />
            </button>
            {media.length > 1 && (
              <button
                type="button"
                className="ww-lightbox-nav ww-lightbox-prev"
                aria-label={t("prevSlide")}
                onClick={() => setSelected((i) => (i - 1 + media.length) % media.length)}
              >
                <ChevronLeft size={22} aria-hidden="true" />
              </button>
            )}
            <div className="ww-lightbox-media">
              {item?.mediaType === "VIDEO" ? (
                <video key={item.url} src={item.url} controls autoPlay preload="metadata" />
              ) : (
                /* eslint-disable-next-line @next/next/no-img-element */
                <img
                  src={item?.url ?? "/assets/placeholders/deck-placeholder.png"}
                  alt={`${title} · ${safeIndex + 1}`}
                />
              )}
            </div>
            {media.length > 1 && (
              <button
                type="button"
                className="ww-lightbox-nav ww-lightbox-next"
                aria-label={t("nextSlide")}
                onClick={() => setSelected((i) => (i + 1) % media.length)}
              >
                <ChevronRight size={22} aria-hidden="true" />
              </button>
            )}
            <p className="ww-lightbox-counter tabular-nums">
              {safeIndex + 1} / {Math.max(1, media.length)}
            </p>
          </div>
        </div>
      )}
    </div>
  );
}
