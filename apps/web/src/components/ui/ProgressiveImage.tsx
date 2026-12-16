'use client';
import { useEffect, useRef, useState, type ImgHTMLAttributes } from 'react';
import { optimizeCloudinaryUrl } from '@/lib/media';

export interface ProgressiveImageProps extends ImgHTMLAttributes<HTMLImageElement> {
  src: string;
  alt: string;
  cloudinaryWidth?: number;
}

export function ProgressiveImage({
  src,
  alt,
  cloudinaryWidth,
  className = '',
  decoding = 'async',
  srcSet,
  sizes,
  onLoad,
  onError,
  ...rest
}: ProgressiveImageProps) {
  const resolvedSrc = cloudinaryWidth ? optimizeCloudinaryUrl(src, cloudinaryWidth) : src;
  const widths = cloudinaryWidth && resolvedSrc !== src
    ? [...new Set([240, 480, 768, cloudinaryWidth].filter(width => width <= cloudinaryWidth))].sort((a, b) => a - b)
    : [];
  const responsiveSrcSet = widths.map(width => `${optimizeCloudinaryUrl(src, width)} ${width}w`).join(', ');
  const imgRef = useRef<HTMLImageElement>(null);
  const [loadedSrc, setLoadedSrc] = useState<string | null>(null);

  useEffect(() => {
    const el = imgRef.current;
    if (el && el.complete && el.naturalWidth > 0) {
      setLoadedSrc(resolvedSrc);
    }
  }, [resolvedSrc]);

  const loaded = loadedSrc === resolvedSrc;

  return (
    /* eslint-disable-next-line @next/next/no-img-element */
    <img
      {...rest}
      ref={imgRef}
      src={resolvedSrc}
      srcSet={srcSet ?? (responsiveSrcSet || undefined)}
      sizes={sizes ?? (responsiveSrcSet ? `(max-width: 600px) 100vw, ${cloudinaryWidth}px` : undefined)}
      alt={alt}
      decoding={decoding}
      className={`ww-progressive-img ${className}`.trim()}
      data-loaded={loaded ? 'true' : 'false'}
      onLoad={event => {
        setLoadedSrc(resolvedSrc);
        onLoad?.(event);
      }}
      onError={event => {
        setLoadedSrc(resolvedSrc);
        onError?.(event);
      }}
    />
  );
}
