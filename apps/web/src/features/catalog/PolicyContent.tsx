'use client';
import { useEffect, useState } from 'react';
import { useLocale } from '@/features/account/AppProviders';
import type { PublicPolicy } from '@/types/catalog.types';
import { catalogApi } from '@/lib/api/catalog.api';
import { Button } from '@/components/ui/Button';
export function PolicyContent({ slug }: { slug: string }) {
  const { t, locale } = useLocale(); const [policy, setPolicy] = useState<PublicPolicy | null>(null); const [failed, setFailed] = useState(false); const [attempt, setAttempt] = useState(0);
  useEffect(() => { let active = true; setPolicy(null); setFailed(false); void catalogApi.policy(slug, locale).then(result => { if (active) setPolicy(result.data); }).catch(() => { if (active) setFailed(true); }); return () => { active = false; }; }, [slug, locale, attempt]);
  return <main className="ww-status-page ww-panel"><h1>{policy?.title || t('policies')}</h1>{policy ? <div className="whitespace-pre-wrap break-words">{policy.bodyMarkdown || t('policyPending')}</div> : failed ? <><p>{t('policyPending')}</p><Button onClick={() => setAttempt(value => value + 1)}>{t('retry')}</Button></> : <p role="status">{t('loading')}</p>}</main>;
}
