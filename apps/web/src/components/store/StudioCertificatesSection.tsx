'use client';
import { useState } from 'react';
import Link from 'next/link';
import { Award, Maximize2 } from 'lucide-react';
import { useLocale } from '@/features/account/AppProviders';
import { ScrollReveal } from '@/components/ui/ScrollReveal';
import { ProgressiveImage } from '@/components/ui/ProgressiveImage';
import {
  activeCertificates,
  formatCertificateDate,
  resolveCertificateText,
} from '@/features/catalog/certificates';
import type { StudioCertificate } from '@/types/catalog.types';
import { CertificateLightboxModal } from './CertificateLightboxModal';

export interface StudioCertificatesSectionProps {
  certificates?: readonly StudioCertificate[] | null;
  variant?: 'home' | 'page';
  maxHomeItems?: number;
}

export function StudioCertificatesSection({
  certificates,
  variant = 'home',
  maxHomeItems = 6,
}: StudioCertificatesSectionProps) {
  const { locale, t } = useLocale();
  const [activeIndex, setActiveIndex] = useState<number | null>(null);

  const items = activeCertificates(certificates);
  if (variant === 'home' && !items.length) return null;

  const visibleItems = variant === 'home' ? items.slice(0, maxHomeItems) : items;

  return (
    <section
      id={variant === 'home' ? 'chung-nhan-doi-tac' : undefined}
      className={variant === 'home' ? 'ww-panel ww-stack ww-cert-section' : 'ww-stack ww-cert-page-list'}
      aria-labelledby="ww-certificates-heading"
    >
      {variant === 'home' && (
        <ScrollReveal>
          <div className="ww-section-head ww-cert-head">
            <div className="ww-cert-head-copy">
              <p className="ww-cert-eyebrow">
                <Award size={15} strokeWidth={1.5} aria-hidden="true" />
                <span>{t('certificatesEyebrow')}</span>
              </p>
              <h2 id="ww-certificates-heading">{t('certificatesTitle')}</h2>
              <p className="ww-muted">{t('certificatesSubtitle')}</p>
            </div>
            <Link className="ww-text-link" href="/chung-nhan">
              {t('certificatesViewAll')} ↗
            </Link>
          </div>
        </ScrollReveal>
      )}

      {visibleItems.length > 0 ? (
        <div className="ww-cert-grid">
          {visibleItems.map((cert, index) => {
            const copy = resolveCertificateText(cert, locale);
            const issued = formatCertificateDate(cert.issuedDate, locale);
            return (
              <ScrollReveal key={cert.id} delayMs={Math.min(index, 5) * 55}>
                <button
                  type="button"
                  className="ww-cert-card"
                  aria-label={`${cert.partnerName} — ${copy.title}. ${t('certificateZoomHint')}`}
                  onClick={() => setActiveIndex(index)}
                  onContextMenu={(event) => event.preventDefault()}
                >
                  <div data-theme="dark" className="ww-media-frame ww-cert-frame">
                    <ProgressiveImage
                      className="ww-cert-img"
                      src={cert.imageUrl}
                      cloudinaryWidth={900}
                      alt={`${cert.partnerName} — ${copy.title}`}
                      draggable={false}
                      loading="lazy"
                    />
                    <span className="ww-cert-zoom" aria-hidden="true">
                      <Maximize2 size={14} strokeWidth={1.6} />
                    </span>
                  </div>
                  <div className="ww-cert-card-body">
                    <span className="ww-cert-partner">{cert.partnerName}</span>
                    <strong className="ww-cert-title">{copy.title}</strong>
                    {copy.description && variant === 'page' && (
                      <p className="ww-muted ww-cert-desc">{copy.description}</p>
                    )}
                    <div className="ww-cert-card-foot">
                      {issued && <span className="ww-muted tabular-nums">{issued}</span>}
                      <span className="ww-cert-inspect">{t('certificateZoomHint')}</span>
                    </div>
                  </div>
                </button>
              </ScrollReveal>
            );
          })}
        </div>
      ) : (
        <div className="ww-panel">
          <p className="ww-muted">{t('certificatesEmpty')}</p>
        </div>
      )}

      <CertificateLightboxModal
        certificates={visibleItems}
        activeIndex={activeIndex}
        onSelectIndex={setActiveIndex}
      />
    </section>
  );
}
