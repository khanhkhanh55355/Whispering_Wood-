'use client';
import { useLocale } from '@/features/account/AppProviders';
import { Button } from '@/components/ui/Button';
import type { MessageKey } from '@/lib/i18n';
export function StoreStates({ loading, error, retry, empty, emptyMessage = 'catalogEmpty' }: { loading?: boolean; error?: Error | null; retry?: () => void; empty?: boolean; emptyMessage?: MessageKey }) {
  const { t, errorText } = useLocale();
  if (error) return <div role="alert" className="ww-notice ww-error"><p>{errorText(error)}</p>{retry && <Button variant="secondary" onClick={retry}>{t('retry')}</Button>}</div>;
  if (loading) {
    return (
      <div role="status" className="ww-skeleton">
        <div className="ww-skeleton-grid" aria-hidden="true">
          {[0, 1, 2].map(item => (
            <div key={item} className="ww-skeleton-card">
              <span className="ww-shimmer-block" />
              <span className="ww-shimmer-line ww-shimmer-line--mid" />
              <span className="ww-shimmer-line ww-shimmer-line--short" />
            </div>
          ))}
        </div>
        <span className="ww-skeleton-label">{t('loading')}</span>
      </div>
    );
  }
  return empty ? <p className="ww-notice">{t(emptyMessage)}</p> : null;
}
