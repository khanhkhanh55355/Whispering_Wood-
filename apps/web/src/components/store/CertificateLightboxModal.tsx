'use client';
import { useEffect } from 'react';
import Link from 'next/link';
import { ChevronLeft, ChevronRight, ShieldCheck } from 'lucide-react';
import { useLocale } from '@/features/account/AppProviders';
import { Modal } from '@/components/ui/Modal';
import { Button } from '@/components/ui/Button';
import { ProgressiveImage } from '@/components/ui/ProgressiveImage';
import {
  formatCertificateDate,
  resolveCertificateText,
} from '@/features/catalog/certificates';
import type { StudioCertificate } from '@/types/catalog.types';

export interface CertificateLightboxModalProps {
  certificates: readonly StudioCertificate[];
  activeIndex: number | null;
  onSelectIndex: (index: number | null) => void;
}

export function CertificateLightboxModal({
  certificates,
  activeIndex,
  onSelectIndex,
}: CertificateLightboxModalProps) {
  const { locale, t } = useLocale();
  const isOpen = activeIndex !== null && activeIndex >= 0 && activeIndex < certificates.length;
  const current = isOpen ? certificates[activeIndex] : null;
  const count = certificates.length;

  useEffect(() => {
    if (!isOpen || count < 2) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'ArrowLeft') {
        event.preventDefault();
        onSelectIndex((activeIndex - 1 + count) % count);
      } else if (event.key === 'ArrowRight') {
        event.preventDefault();
        onSelectIndex((activeIndex + 1) % count);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [isOpen, activeIndex, count, onSelectIndex]);

  const copy = current ? resolveCertificateText(current, locale) : null;
  const issued = current ? formatCertificateDate(current.issuedDate, locale) : null;

  return (
    <Modal
      open={isOpen}
      size="xl"
      title={current ? current.partnerName : t('certificatesTitle')}
      onClose={() => onSelectIndex(null)}
    >
      {current && copy && (
        <div className="ww-cert-lightbox">
          <div
            data-theme="dark"
            className="ww-media-frame ww-cert-lightbox-stage"
            onContextMenu={(event) => event.preventDefault()}
          >
            <ProgressiveImage
              className="ww-cert-lightbox-img"
              src={current.imageUrl}
              cloudinaryWidth={1600}
              alt={`${current.partnerName} — ${copy.title}`}
              draggable={false}
              loading="eager"
            />
          </div>

          <div className="ww-cert-lightbox-meta">
            <div className="ww-cert-lightbox-head">
              <div className="ww-cert-lightbox-copy">
                <p className="ww-cert-eyebrow">
                  <ShieldCheck size={14} strokeWidth={1.5} aria-hidden="true" />
                  <span>{current.partnerName}</span>
                </p>
                <h3>{copy.title}</h3>
                {copy.description && <p className="ww-muted">{copy.description}</p>}
              </div>
              {issued && (
                <div className="ww-cert-issued tabular-nums">
                  <span>{t('certificateIssuedLabel')}</span>
                  <strong>{issued}</strong>
                </div>
              )}
            </div>

            <div className="ww-cert-lightbox-footer">
              <div className="ww-actions">
                {current.studio && current.studio.isActive && current.studio.slug !== 'other' && (
                  <Link
                    className="ww-button"
                    href={`/san-pham?studio=${encodeURIComponent(current.studio.slug)}`}
                    onClick={() => onSelectIndex(null)}
                  >
                    {t('certificateViewStudioDecks')} {current.studio.name} ↗
                  </Link>
                )}
              </div>

              {count > 1 && (
                <div className="ww-cert-lightbox-nav">
                  <span className="ww-muted tabular-nums">
                    {String((activeIndex ?? 0) + 1).padStart(2, '0')} / {String(count).padStart(2, '0')}
                  </span>
                  <Button
                    variant="secondary"
                    aria-label={t('certificatePrev')}
                    onClick={() => onSelectIndex(((activeIndex ?? 0) - 1 + count) % count)}
                  >
                    <ChevronLeft size={16} aria-hidden="true" />
                  </Button>
                  <Button
                    variant="secondary"
                    aria-label={t('certificateNext')}
                    onClick={() => onSelectIndex(((activeIndex ?? 0) + 1) % count)}
                  >
                    <ChevronRight size={16} aria-hidden="true" />
                  </Button>
                </div>
              )}
            </div>

            <p className="ww-cert-protected-note">{t('certificateProtectedNote')}</p>
          </div>
        </div>
      )}
    </Modal>
  );
}
