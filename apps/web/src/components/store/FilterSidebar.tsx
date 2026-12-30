'use client';
import Link from 'next/link';
import { useEffect, useState } from 'react';
import { ChevronDown, SlidersHorizontal } from 'lucide-react';
import { useLocale } from '@/features/account/AppProviders';
import { Button } from '@/components/ui/Button';
import { useStoreConfig } from '@/features/catalog/useStoreConfig';
import { resolveCategoryItem } from '@/features/catalog/categoryNav';

type FilterKey = 'system' | 'stockMode' | 'studio' | 'category' | 'level';
type FilterOption = { value: string; label: string; full?: boolean };
type FilterGroup = {
  key: FilterKey;
  title: string;
  tone: 'gold' | 'celestial';
  cols: 2 | 3;
  options: FilterOption[];
};

const PRESERVED_PARAMS = ['sort', 'limit', 'minPrice', 'maxPrice', 'publisher', 'author', 'illustrator', 'tags', 'isOwnBrand', 'onSale', 'hasEdgeFinish'] as const;

function FilterSidebarForm({
  params,
  apply,
}: {
  params: URLSearchParams;
  apply: (data: FormData) => void;
}) {
  const { t } = useLocale();
  const { config } = useStoreConfig();

  const [draft, setDraft] = useState<Record<FilterKey, string>>(() => ({
    category: resolveCategoryItem(params.get('category'))?.code ?? params.get('category') ?? '',
    system: params.get('system') ?? '',
    stockMode: params.get('stockMode') ?? '',
    studio: params.get('studio') ?? '',
    level: params.get('level') ?? '',
  }));

  const groups: FilterGroup[] = [
    {
      key: 'system',
      title: t('system'),
      tone: 'gold',
      cols: 2,
      options: [
        { value: 'RWS', label: t('systemRwsShort'), full: true },
        { value: 'THOTH', label: t('THOTH') },
        { value: 'MARSEILLE', label: t('MARSEILLE') },
        { value: 'OTHER', label: t('OTHER'), full: true },
      ],
    },
    {
      key: 'stockMode',
      title: t('status'),
      tone: 'celestial',
      cols: 2,
      options: [
        { value: 'IN_STOCK', label: t('IN_STOCK') },
        { value: 'ORDER', label: t('stockOrderShort') },
        { value: 'PRE_ORDER', label: t('stockPreOrderShort'), full: true },
      ],
    },
    {
      key: 'studio',
      title: t('studio'),
      tone: 'gold',
      cols: 3,
      options: [...(config?.studios ?? [])].sort((a, b) => Number(a.slug === 'other') - Number(b.slug === 'other') || a.sortOrder - b.sortOrder).map(studio => ({ value: studio.slug, label: studio.slug === 'other' ? t('studioOther') : studio.name })),
    },
    {
      key: 'category',
      title: t('category'),
      tone: 'celestial',
      cols: 2,
      options: [
        { value: 'TAROT', label: t('TAROT') },
        { value: 'ORACLE', label: t('ORACLE') },
        { value: 'LENORMAND', label: t('LENORMAND') },
        { value: 'ACCESSORY', label: t('ACCESSORY') },
        { value: 'OTHER', label: t('OTHER'), full: true },
      ],
    },
    {
      key: 'level',
      title: t('level'),
      tone: 'gold',
      cols: 2,
      options: [
        { value: 'BEGINNER', label: t('BEGINNER') },
        { value: 'INTERMEDIATE', label: t('INTERMEDIATE') },
        { value: 'COLLECTOR', label: t('COLLECTOR'), full: true },
      ],
    },
  ];

  const toggleDraft = (key: FilterKey, value: string) => {
    setDraft(prev => ({ ...prev, [key]: prev[key] === value ? '' : value }));
  };

  return (
    <form
      className="ww-filter-form"
      onSubmit={event => {
        event.preventDefault();
        const data = new FormData(event.currentTarget);
        data.delete('page');
        apply(data);
      }}
    >
      {PRESERVED_PARAMS.map(name => {
        const value = name === 'tags' ? params.getAll('tags').join(',') : (params.get(name) ?? '');
        return value ? <input key={name} type="hidden" name={name} value={value} /> : null;
      })}

      <input
        className="ww-input"
        name="q"
        type="search"
        aria-label={t('search')}
        placeholder={t('filterSearchPlaceholder')}
        defaultValue={params.get('q') ?? ''}
        maxLength={200}
      />

      {groups.filter(group => group.options.length > 0).map(group => (
        <div className="ww-filter-group" key={group.key} role="group" aria-label={group.title}>
          <input type="hidden" name={group.key} value={draft[group.key]} />
          <span className="ww-filter-group-title" data-tone={group.tone}>
            {group.title}
          </span>
          <div className="ww-filter-chips" data-cols={group.cols} data-studio={group.key === 'studio' ? 'true' : undefined}>
            {group.options.map(option => {
              const active = draft[group.key] === option.value;
              return (
                <button
                  key={option.value}
                  type="button"
                  className="ww-filter-chip"
                  data-full={option.full ? 'true' : undefined}
                  aria-pressed={active}
                  onClick={() => toggleDraft(group.key, option.value)}
                >
                  <span className="ww-filter-check" aria-hidden="true">
                    {active ? '✓' : '○'}
                  </span>
                  <span className="ww-filter-chip-label">{option.label}</span>
                </button>
              );
            })}
          </div>
        </div>
      ))}

      <div className="ww-filter-actions">
        <Button type="submit">{t('apply')}</Button>
        <Link className="ww-text-link" href="/san-pham">
          {t('clearFilters')}
        </Link>
      </div>
    </form>
  );
}

export function FilterSidebar({
  params,
  apply,
}: {
  params: URLSearchParams;
  apply: (data: FormData) => void;
}) {
  const { t } = useLocale();
  const [expanded, setExpanded] = useState(false);
  const filterKey = params.toString();
  useEffect(() => setExpanded(false), [filterKey]);
  const count = [...params.entries()].filter(([key, value]) => value && !['sort', 'limit', 'page'].includes(key)).length;
  return (
    <aside className="ww-filter" aria-label={t('filters')} data-expanded={expanded}>
      <button
        className="ww-filter-toggle ww-button"
        data-variant="secondary"
        type="button"
        aria-expanded={expanded}
        aria-controls="catalog-filter-fields"
        onClick={() => setExpanded(value => !value)}
      >
        <span className="ww-filter-toggle-label">
          <SlidersHorizontal size={16} aria-hidden="true" />
          <span>{t('filters')}{count > 0 ? ` (${count})` : ''}</span>
        </span>
        <ChevronDown className="ww-filter-toggle-chevron" size={16} aria-hidden="true" />
      </button>
      <h2>{t('filters')}</h2>
      <div id="catalog-filter-fields" className="ww-filter-fields">
      <FilterSidebarForm key={params.toString()} params={params} apply={apply} />
      </div>
    </aside>
  );
}
