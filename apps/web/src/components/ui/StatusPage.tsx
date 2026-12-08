'use client';
import Link from 'next/link';
import { useLocale } from '@/features/account/AppProviders';
import { useStoreConfig } from '@/features/catalog/useStoreConfig';
import { Button } from './Button';
export function StatusPage({ status, reset }: { status: 404 | 403 | 500 | 503; reset?: () => void }) {
  const { t } = useLocale(); const { config, refresh } = useStoreConfig();
  const title = status === 404 ? 'notFound' : status === 403 ? 'forbidden' : status === 503 ? 'maintenance' : 'serverError';
  const body = status === 404 ? 'notFoundBody' : status === 403 ? 'forbiddenBody' : status === 503 ? 'maintenanceBody' : 'serverErrorBody';
  return <main className="ww-status-page"><span className="font-mono-meta tabular-nums">{status}</span><h1>{t(title)}</h1><p className="ww-muted">{status === 503 && config?.maintenanceMessage ? config.maintenanceMessage : t(body)}</p>
    <div className="ww-actions"><Link className="ww-button" href="/">{t('home')}</Link>{status === 403 && <Link className="ww-button" href="/dang-nhap">{t('login')}</Link>}{(reset || status === 503) && <Button onClick={reset ?? (() => { void refresh(); })}>{t('retry')}</Button>}<Link className="ww-button" data-variant="secondary" href="/?support=1">{t('support')}</Link>{config?.messengerPageUrl && <a className="ww-button" data-variant="secondary" href={config.messengerPageUrl} target="_blank" rel="noreferrer">{t('messenger')}</a>}</div>
  </main>;
}
