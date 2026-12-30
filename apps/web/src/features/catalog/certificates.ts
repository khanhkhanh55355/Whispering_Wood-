import type { StudioCertificate } from '@/types/catalog.types';
import type { Locale } from '@/types/common.types';

export function activeCertificates(
  certificates?: readonly StudioCertificate[] | null,
): StudioCertificate[] {
  if (!Array.isArray(certificates) || !certificates.length) return [];
  return certificates
    .filter((cert) => cert.isActive)
    .slice()
    .sort(
      (a, b) =>
        a.sortOrder - b.sortOrder ||
        b.createdAt.localeCompare(a.createdAt) ||
        a.id.localeCompare(b.id),
    );
}

export function resolveCertificateText(
  certificate: Pick<StudioCertificate, 'title' | 'description' | 'translations'>,
  locale: Locale,
): { title: string; description: string | null } {
  if (locale === 'vi') {
    return {
      title: certificate.title,
      description: certificate.description?.trim() ? certificate.description : null,
    };
  }
  const translated = certificate.translations?.[locale];
  const title = translated?.title?.trim() || certificate.title;
  const description =
    translated?.description?.trim() ||
    (certificate.description?.trim() ? certificate.description : null);
  return { title, description };
}

export function extractIsoDatePart(iso?: string | null): string {
  if (!iso) return '';
  const match = /^(\d{4}-\d{2}-\d{2})/.exec(iso.trim());
  return match ? match[1] : '';
}

const DATE_LOCALES: Record<Locale, string> = {
  vi: 'vi-VN',
  en: 'en-US',
  zh: 'zh-CN',
  ko: 'ko-KR',
};

export function formatCertificateDate(
  issuedDate: string | null | undefined,
  locale: Locale,
): string | null {
  const datePart = extractIsoDatePart(issuedDate);
  if (!datePart) return null;
  const [yearStr, monthStr, dayStr] = datePart.split('-');
  const year = Number(yearStr);
  const month = Number(monthStr);
  const day = Number(dayStr);
  if (!year || !month || !day) return null;
  const utc = new Date(Date.UTC(year, month - 1, day));
  if (Number.isNaN(utc.getTime())) return null;
  return new Intl.DateTimeFormat(DATE_LOCALES[locale], {
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    timeZone: 'UTC',
  }).format(utc);
}
