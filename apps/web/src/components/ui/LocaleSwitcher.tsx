'use client';
import { useLocale } from '@/features/account/AppProviders';
import { locales, localeNames, resolveLocale } from '@/lib/i18n';
export function LocaleSwitcher() {
  const { locale, setLocale, t } = useLocale();
  return <select className="ww-input ww-locale" aria-label={t('language')} value={locale} onChange={event => setLocale(resolveLocale(event.target.value))}>
    {locales.map(value => <option key={value} value={value}>{localeNames[value]}</option>)}
  </select>;
}
