'use client';
import Link from 'next/link';
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { useLocale } from '@/features/account/AppProviders';
import type { PublicPolicy } from '@/types/catalog.types';
import { catalogApi } from '@/lib/api/catalog.api';
import { Button } from '@/components/ui/Button';
import { BoneSkeleton } from '@/components/ui/BoneSkeleton';
import { PolicyFixture } from '@/components/ui/SkeletonFixtures';
import { renderSafeMarkdown } from '@/components/store/MarkdownContent';
import { MANDATORY_POLICY_LINKS } from './policyLinks';

export function renderPolicyMarkdown(markdown: string): ReactNode[] {
  return renderSafeMarkdown(markdown, { allowCloudinaryImages: false });
}

export function PolicyContent({
  slug,
  initialPolicy,
}: {
  slug: string;
  initialPolicy?: PublicPolicy;
}) {
  const { t, locale } = useLocale();
  const [policy, setPolicy] = useState<PublicPolicy | null>(() => initialPolicy ?? null);
  const [failed, setFailed] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const navRef = useRef<HTMLElement>(null);

  useEffect(() => {
    const nav = navRef.current;
    if (!nav) return;
    const activeTab = nav.querySelector<HTMLElement>('[data-active="true"]');
    if (!activeTab || nav.scrollWidth <= nav.clientWidth) return;
    nav.scrollLeft = Math.max(0, activeTab.offsetLeft - (nav.clientWidth - activeTab.clientWidth) / 2);
  }, [slug]);

  useEffect(() => {
    let active = true;
    setPolicy(prev => (prev?.slug === slug ? prev : null));
    setFailed(false);
    void catalogApi
      .policy(slug, locale)
      .then(result => {
        if (active) setPolicy(result.data);
      })
      .catch(() => {
        if (active) setFailed(true);
      });
    return () => {
      active = false;
    };
  }, [slug, locale, attempt]);

  return (
    <main className="ww-store-page ww-policy-page">
      <div className="ww-policy-layout">
        <aside className="ww-panel ww-policy-sidebar">
          <nav ref={navRef} className="ww-policy-nav" aria-label={t('policies')}>
            {MANDATORY_POLICY_LINKS.map((tab, index) => {
              const active = slug === tab.slug;
              return (
                <Link
                  key={tab.slug}
                  href={`/chinh-sach/${tab.slug}`}
                  className="ww-policy-tab"
                  data-active={active ? 'true' : undefined}
                  aria-current={active ? 'page' : undefined}
                >
                  <span className="ww-policy-tab-index tabular-nums" aria-hidden="true">
                    {String(index + 1).padStart(2, '0')}
                  </span>
                  <span className="ww-policy-tab-label">{t(tab.tabLabelKey)}</span>
                </Link>
              );
            })}
          </nav>
        </aside>

        <article className="ww-panel ww-policy-card">
          <header className="ww-policy-header">
            <h1>{policy?.title || t('policies')}</h1>
          </header>

          <div className="ww-policy-body-wrap">
            <BoneSkeleton
              name="store-policy-article"
              loading={!policy && !failed}
              fixture={<PolicyFixture />}
            >
              {policy ? (
                <div className="ww-policy-body break-words">
                  {policy.bodyMarkdown?.trim() ? renderPolicyMarkdown(policy.bodyMarkdown) : <p>{t('policyPending')}</p>}
                </div>
              ) : failed ? (
                <div className="ww-stack">
                  <p>{t('policyPending')}</p>
                  <Button onClick={() => setAttempt(value => value + 1)}>{t('retry')}</Button>
                </div>
              ) : null}
            </BoneSkeleton>
          </div>
        </article>
      </div>
    </main>
  );
}
