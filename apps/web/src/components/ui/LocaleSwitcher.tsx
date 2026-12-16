'use client';
import { ChevronDown } from 'lucide-react';
import { useLocale } from '@/features/account/AppProviders';
import { locales, localeCodes, localeNames, resolveLocale } from '@/lib/i18n';

export function LocaleSwitcher({ compact = false }: { compact?: boolean }) {
  const { locale, setLocale, t } = useLocale();

  if (!compact) {
    return (
      <select
        name="locale"
        className="ww-input ww-locale"
        aria-label={t('language')}
        value={locale}
        onChange={event => setLocale(resolveLocale(event.target.value))}
      >
        {locales.map(value => (
          <option key={value} value={value}>
            {localeNames[value]}
          </option>
        ))}
      </select>
    );
  }

  return (
    <span className="ww-locale-wrap">
      <select
        name="locale"
        className="ww-input ww-locale ww-locale-compact"
        aria-label={t('language')}
        value={locale}
        onChange={event => setLocale(resolveLocale(event.target.value))}
      >
        {locales.map(value => (
          <option key={value} value={value}>
            {localeCodes[value]}
          </option>
        ))}
      </select>
      <ChevronDown className="ww-locale-chevron" size={14} aria-hidden="true" />
    </span>
  );
}
