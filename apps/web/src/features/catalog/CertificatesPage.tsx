'use client';
import Link from 'next/link';
import { Award } from 'lucide-react';
import { useLocale } from '@/features/account/AppProviders';
import { useResource } from './useResource';
import { catalogApi } from '@/lib/api/catalog.api';
import { StoreStates } from '@/components/store/StoreStates';
import { StudioCertificatesSection } from '@/components/store/StudioCertificatesSection';
import type { StudioCertificate } from '@/types/catalog.types';

export function CertificatesPage({
  initialCertificates,
}: {
  initialCertificates?: StudioCertificate[];
} = {}) {
  const { t } = useLocale();
  const certificates = useResource(
    () => catalogApi.certificates().then((res) => res.data),
    'certificates-page',
    true,
    { initialData: initialCertificates },
  );

  return (
    <main className="ww-store-page ww-stack">
      <header className="ww-panel ww-cert-page-hero">
        <p className="ww-cert-eyebrow">
          <Award size={16} strokeWidth={1.5} aria-hidden="true" />
          <span>{t('certificatesEyebrow')}</span>
        </p>
        <h1 id="ww-certificates-heading">{t('certificatesPageTitle')}</h1>
        <p className="ww-muted">{t('certificatesPageIntro')}</p>
        <div className="ww-actions">
          <Link className="ww-button" href="/san-pham">
            {t('exploreDecks')} ↗
          </Link>
        </div>
      </header>

      <StoreStates
        loading={certificates.loading && !certificates.data}
        error={certificates.error}
        retry={certificates.retry}
      />

      {certificates.data && (
        <StudioCertificatesSection certificates={certificates.data} variant="page" />
      )}
    </main>
  );
}
