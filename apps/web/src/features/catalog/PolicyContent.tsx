'use client';
import Link from 'next/link';
import { Fragment, useEffect, useRef, useState, type ReactNode } from 'react';
import { useLocale } from '@/features/account/AppProviders';
import type { PublicPolicy } from '@/types/catalog.types';
import { catalogApi } from '@/lib/api/catalog.api';
import { Button } from '@/components/ui/Button';
import { BoneSkeleton } from '@/components/ui/BoneSkeleton';
import { PolicyFixture } from '@/components/ui/SkeletonFixtures';
import { MANDATORY_POLICY_LINKS } from './policyLinks';

function isSafePolicyHref(href: string): 'internal' | 'external' | 'contact' | null {
  if (href.startsWith('/') && !href.startsWith('//')) return 'internal';
  if (href.startsWith('https://')) return 'external';
  if (href.startsWith('mailto:') || href.startsWith('tel:')) return 'contact';
  return null;
}

function renderInline(text: string): ReactNode[] {
  const nodes: ReactNode[] = [];
  const pattern = /(\[[^\]]+\]\(([^)\s]+)\)|`[^`]+`|\*\*[^*]+\*\*|\*[^*]+\*)/g;
  let lastIndex = 0;
  let match: RegExpExecArray | null;
  let key = 0;
  while ((match = pattern.exec(text)) !== null) {
    if (match.index > lastIndex) nodes.push(text.slice(lastIndex, match.index));
    const token = match[0];
    if (token.startsWith('[')) {
      const splitIdx = token.indexOf('](');
      const label = token.slice(1, splitIdx);
      const href = match[2] ?? '';
      const kind = isSafePolicyHref(href);
      if (kind === 'internal') {
        nodes.push(
          <Link key={`a-${key++}`} href={href} className="ww-policy-link">
            {label}
          </Link>,
        );
      } else if (kind === 'external') {
        nodes.push(
          <a
            key={`a-${key++}`}
            href={href}
            target="_blank"
            rel="noopener noreferrer"
            className="ww-policy-link"
          >
            {label}
          </a>,
        );
      } else if (kind === 'contact') {
        nodes.push(
          <a key={`a-${key++}`} href={href} className="ww-policy-link">
            {label}
          </a>,
        );
      } else {
        nodes.push(label);
      }
    } else if (token.startsWith('`') && token.endsWith('`')) {
      nodes.push(
        <code key={`c-${key++}`} className="ww-policy-code">
          {token.slice(1, -1)}
        </code>,
      );
    } else if (token.startsWith('**') && token.endsWith('**')) {
      nodes.push(<strong key={`b-${key++}`}>{token.slice(2, -2)}</strong>);
    } else if (token.startsWith('*') && token.endsWith('*')) {
      nodes.push(<em key={`i-${key++}`}>{token.slice(1, -1)}</em>);
    }
    lastIndex = pattern.lastIndex;
  }
  if (lastIndex < text.length) nodes.push(text.slice(lastIndex));
  return nodes;
}

function splitTableRow(line: string): string[] {
  const trimmed = line.trim().replace(/^\|/, '').replace(/\|$/, '');
  return trimmed.split('|').map(cell => cell.trim());
}

function isTableSeparator(line: string): boolean {
  const trimmed = line.trim();
  if (!trimmed.includes('|')) return false;
  const cells = splitTableRow(trimmed);
  return cells.length > 0 && cells.every(cell => /^:?-{3,}:?$/.test(cell));
}

export function renderPolicyMarkdown(markdown: string): ReactNode[] {
  const lines = markdown.replace(/\r\n/g, '\n').split('\n');
  const blocks: ReactNode[] = [];
  let index = 0;

  while (index < lines.length) {
    const raw = lines[index] ?? '';
    const line = raw.trim();
    if (!line) {
      index += 1;
      continue;
    }

    if (line === '---' || line === '***') {
      blocks.push(<hr key={`hr-${index}`} />);
      index += 1;
      continue;
    }

    if (line.startsWith('### ')) {
      blocks.push(<h3 key={`h3-${index}`}>{renderInline(line.slice(4).trim())}</h3>);
      index += 1;
      continue;
    }

    if (line.startsWith('## ')) {
      blocks.push(<h2 key={`h2-${index}`}>{renderInline(line.slice(3).trim())}</h2>);
      index += 1;
      continue;
    }

    if (line.startsWith('# ')) {
      blocks.push(<h2 key={`h1-${index}`}>{renderInline(line.slice(2).trim())}</h2>);
      index += 1;
      continue;
    }

    if (line.startsWith('> ')) {
      const start = index;
      const quoteLines: string[] = [];
      while (index < lines.length && (lines[index] ?? '').trim().startsWith('> ')) {
        quoteLines.push((lines[index] ?? '').trim().slice(2).trim());
        index += 1;
      }
      blocks.push(
        <blockquote key={`q-${start}`} className="ww-policy-callout">
          {quoteLines.map((item, i) => (
            <p key={i}>{renderInline(item)}</p>
          ))}
        </blockquote>,
      );
      continue;
    }

    if (
      line.startsWith('|') &&
      index + 1 < lines.length &&
      isTableSeparator(lines[index + 1] ?? '')
    ) {
      const start = index;
      const headers = splitTableRow(line);
      index += 2;
      const rows: string[][] = [];
      while (index < lines.length && (lines[index] ?? '').trim().startsWith('|')) {
        rows.push(splitTableRow(lines[index] ?? ''));
        index += 1;
      }
      blocks.push(
        <div key={`tbl-${start}`} className="ww-policy-table-wrap">
          <table className="ww-policy-table">
            <thead>
              <tr>
                {headers.map((header, i) => (
                  <th key={i} scope="col">
                    {renderInline(header)}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {rows.map((row, rowIndex) => (
                <tr key={rowIndex}>
                  {headers.map((_, colIndex) => (
                    <td key={colIndex}>{renderInline(row[colIndex] ?? '')}</td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>,
      );
      continue;
    }

    if (/^[-*]\s+/.test(line)) {
      const start = index;
      const items: string[] = [];
      while (index < lines.length && /^[-*]\s+/.test((lines[index] ?? '').trim())) {
        items.push((lines[index] ?? '').trim().replace(/^[-*]\s+/, ''));
        index += 1;
      }
      blocks.push(
        <ul key={`ul-${start}`}>
          {items.map((item, i) => (
            <li key={i}>{renderInline(item)}</li>
          ))}
        </ul>,
      );
      continue;
    }

    if (/^\d+\.\s+/.test(line)) {
      const start = index;
      const items: string[] = [];
      while (index < lines.length && /^\d+\.\s+/.test((lines[index] ?? '').trim())) {
        items.push((lines[index] ?? '').trim().replace(/^\d+\.\s+/, ''));
        index += 1;
      }
      blocks.push(
        <ol key={`ol-${start}`}>
          {items.map((item, i) => (
            <li key={i}>{renderInline(item)}</li>
          ))}
        </ol>,
      );
      continue;
    }

    const start = index;
    const paraLines: string[] = [];
    while (
      index < lines.length &&
      (lines[index] ?? '').trim() !== '' &&
      !/^(#{1,3}\s+|>\s+|[-*]\s+|\d+\.\s+|\||---$|\*\*\*$)/.test((lines[index] ?? '').trim())
    ) {
      paraLines.push((lines[index] ?? '').trim());
      index += 1;
    }
    blocks.push(
      <p key={`p-${start}`}>
        {paraLines.map((part, i) => (
          <Fragment key={i}>
            {i > 0 && <br />}
            {renderInline(part)}
          </Fragment>
        ))}
      </p>,
    );
  }

  return blocks;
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
