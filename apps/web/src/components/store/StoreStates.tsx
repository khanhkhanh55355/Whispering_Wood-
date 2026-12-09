'use client';
import { useLocale } from '@/features/account/AppProviders';
import { Button } from '@/components/ui/Button';
export function StoreStates({ loading, error, retry, empty }: { loading?: boolean; error?: Error | null; retry?: () => void; empty?: boolean }) {
  const { t, errorText } = useLocale();
  if (error) return <div role="alert" className="ww-notice ww-error"><p>{errorText(error)}</p>{retry && <Button variant="secondary" onClick={retry}>{t('retry')}</Button>}</div>;
  if (loading) return <div role="status" className="ww-skeleton">{t('loading')}</div>;
  return empty ? <p className="ww-notice">{t('catalogEmpty')}</p> : null;
}
