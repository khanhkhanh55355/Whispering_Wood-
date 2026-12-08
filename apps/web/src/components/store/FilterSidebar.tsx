'use client';
import Link from 'next/link';
import { useLocale } from '@/features/account/AppProviders';
import { Button } from '@/components/ui/Button';
import { Input } from '@/components/ui/Input';
export function FilterSidebar({ params, apply }: { params: URLSearchParams; apply: (data: FormData) => void }) {
  const { t } = useLocale();
  const groups = { category: ['TAROT', 'ORACLE', 'LENORMAND', 'ACCESSORY', 'OTHER'], system: ['RWS', 'THOTH', 'MARSEILLE', 'OTHER'], stockMode: ['IN_STOCK', 'ORDER', 'PRE_ORDER', 'OUT_OF_STOCK'], originCountry: ['VN', 'CN', 'US', 'EU', 'JP', 'KR', 'OTHER'], level: ['BEGINNER', 'INTERMEDIATE', 'COLLECTOR'] };
  return <aside className="ww-filter"><h2>{t('filters')}</h2><form key={params.toString()} className="ww-stack" onSubmit={event => { event.preventDefault(); apply(new FormData(event.currentTarget)); }}>
    <Input label={t('search')} name="q" type="search" defaultValue={params.get('q') ?? ''} maxLength={255} />
    {Object.entries(groups).map(([key, values]) => <label className="ww-field" key={key}>{t(key as Parameters<typeof t>[0])}<select className="ww-input" name={key} defaultValue={params.get(key) ?? ''}><option value="">{t('all')}</option>{values.map(value => <option key={value} value={value}>{t(value as Parameters<typeof t>[0]) || value}</option>)}</select></label>)}
    <div className="ww-form-grid"><Input label={t('minPrice')} name="minPrice" type="number" min={0} max={2147483647} step={1} defaultValue={params.get('minPrice') ?? ''} /><Input label={t('maxPrice')} name="maxPrice" type="number" min={0} max={2147483647} step={1} defaultValue={params.get('maxPrice') ?? ''} /></div>
    {(['publisher', 'author', 'illustrator', 'tags'] as const).map(key => <Input key={key} label={t(key)} name={key} defaultValue={params.getAll(key).join(',')} maxLength={255} />)}
    <label className="ww-check"><input type="checkbox" name="isOwnBrand" value="true" defaultChecked={params.get('isOwnBrand') === 'true'} />{t('ownBrand')}</label>
    <label className="ww-field">{t('sort')}<select className="ww-input" name="sort" defaultValue={params.get('sort') ?? 'newest'}>{['newest', 'bestselling', 'price_asc', 'price_desc'].map(value => <option key={value} value={value}>{t(value as Parameters<typeof t>[0])}</option>)}</select></label>
    <Button type="submit">{t('apply')}</Button><Link className="ww-text-link" href="/san-pham">{t('clearFilters')}</Link>
  </form></aside>;
}
