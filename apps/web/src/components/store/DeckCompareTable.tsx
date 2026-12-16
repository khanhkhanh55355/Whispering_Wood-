'use client';
import type { CatalogVariant } from '@/types/catalog.types';
import { useLocale } from '@/features/account/AppProviders';
export function DeckCompareTable({ variants, selected, id }: { variants: CatalogVariant[]; selected: string; id?: string }) {
  const { t, locale } = useLocale();
  const rows: [string, (v: CatalogVariant) => string][] = [
    ['cardCount', v => String(v.cardCount ?? '—')], ['cardSize', v => v.cardSizeMm ?? '—'], ['paper', v => v.paperGsm ?? '—'],
    ['finish', v => [v.cardFinish, v.edgeFinish].filter(Boolean).join(' · ') || '—'], ['box', v => v.boxType ?? '—'], ['guidebook', v => [t(v.guidebookType), v.guidebookLang].filter(Boolean).join(' · ')],
  ];
  return <div id={id} className="ww-table-wrap" tabIndex={0} role="region" aria-label={t('compare')}><table className="ww-compare"><caption>{t('compare')}</caption><thead><tr><th scope="col">{t('specs')}</th>{variants.map(v => <th scope="col" key={v.id} data-selected={v.id === selected}>{locale === 'en' ? v.nameEn || v.nameVi : v.nameVi}{v.id === selected ? ` · ${t('selected')}` : ''}</th>)}</tr></thead><tbody>{rows.map(([key, value]) => <tr key={key}><th scope="row">{t(key as Parameters<typeof t>[0])}</th>{variants.map(v => <td key={v.id} data-selected={v.id === selected}>{value(v)}</td>)}</tr>)}</tbody></table></div>;
}
