"use client";

import { useEffect, useState, type CSSProperties } from 'react';
import { usePathname, useRouter, useSearchParams } from 'next/navigation';
import { useLocale } from '@/features/account/AppProviders';
import { useAdminResource } from '@/features/admin/useAdmin';
import { csvCell } from '@/features/admin/FinancialJournal';
import { adminApi } from '@/lib/api/admin.api';
import { emitToast } from '@/lib/toast';
import type { AdminAnalytics, AnalyticsQuery, AnalyticsSummary } from '@/types/admin.types';
import type { MessageKey } from '@/lib/i18n';
import { Button } from '@/components/ui/Button';
import { DatePickerInput } from '@/components/ui/DatePickerInput';
import { BoneSkeleton } from '@/components/ui/BoneSkeleton';
import { ErpAnalyticsFixture } from '@/components/ui/SkeletonFixtures';
import { ErpState, saveFile } from './ErpUi';

const metrics: (keyof AnalyticsSummary)[] = ['netRevenue', 'netBankCash', 'totalOrders', 'completedOrders', 'cancelledOrders', 'refundedOrders', 'averageOrderValue'];
const colors = ['--accent-celestial', '--accent-gold', '--accent-rose', '--accent-gold', '--accent-error'];
const key = (value: string) => `analytics_${value}` as MessageKey;
const currentVnYear = () => new Date(Date.now() + 7 * 3600000).getUTCFullYear();

function queryKey(q: AnalyticsQuery) {
  if (q.year !== undefined) return `analytics:year:${q.year}`;
  if (q.from && q.to) return `analytics:custom:${q.from}:${q.to}`;
  return `analytics:year:${currentVnYear()}`;
}

function csvFileName(data: AdminAnalytics) {
  if (data.range === 'year' && data.year) return `bao-cao-doanh-thu-${data.year}.csv`;
  if (data.range === 'custom' && data.from && data.to) return `bao-cao-doanh-thu-${data.from}_${data.to}.csv`;
  return `bao-cao-doanh-thu-${data.range}.csv`;
}

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
const YEAR_RE = /^\d{4}$/;

function parseAnalyticsQuery(params: URLSearchParams): AnalyticsQuery {
  const from = params.get('from');
  const to = params.get('to');
  if (from && to && DATE_RE.test(from) && DATE_RE.test(to) && from <= to) {
    return { from, to };
  }
  const year = params.get('year');
  if (year && YEAR_RE.test(year)) {
    return { year: Number(year) };
  }
  return { year: currentVnYear() };
}

export function AnalyticsCharts() {
  const { t, locale } = useLocale();
  const pathname = usePathname();
  const router = useRouter();
  const searchParams = useSearchParams();
  const [query, setQuery] = useState<AnalyticsQuery>(() => parseAnalyticsQuery(searchParams));
  const [fromInput, setFromInput] = useState(() => (query.from ?? ''));
  const [toInput, setToInput] = useState(() => (query.to ?? ''));
  const [rangeError, setRangeError] = useState('');
  const [knownYears, setKnownYears] = useState<number[]>(() => [currentVnYear()]);
  const syncUrl = (nextQuery: AnalyticsQuery) => {
    const next = new URLSearchParams(searchParams.toString());
    next.delete('year');
    next.delete('from');
    next.delete('to');
    if (nextQuery.from && nextQuery.to) {
      next.set('from', nextQuery.from);
      next.set('to', nextQuery.to);
    } else if (nextQuery.year !== undefined && nextQuery.year !== currentVnYear()) {
      next.set('year', String(nextQuery.year));
    }
    const qs = next.toString();
    router.replace(qs ? `${pathname}?${qs}` : pathname, { scroll: false });
  };
  const cacheKey = queryKey(query);
  const resource = useAdminResource(() => adminApi.analytics(query), cacheKey);
  const data = resource.data?.data;
  const yearsKey = data?.availableYears?.join(',') ?? '';
  useEffect(() => {
    if (yearsKey) setKnownYears(yearsKey.split(',').map(Number));
  }, [yearsKey]);
  const years = Array.from(
    new Set([...(data?.availableYears?.length ? data.availableYears : knownYears), ...(query.year !== undefined ? [query.year] : [])]),
  ).sort((a, b) => b - a);
  const money = (value: number) => `${value.toLocaleString(locale)} ₫`;
  const formatPeriodRange = (value: AdminAnalytics) => {
    const startLabel = new Date(value.period.start).toLocaleDateString(locale, { timeZone: value.timeZone });
    const endDate = new Date(Math.max(Date.parse(value.period.start), Date.parse(value.period.end) - 86400000));
    const endLabel = endDate.toLocaleDateString(locale, { timeZone: value.timeZone });
    return `${startLabel} – ${endLabel}`;
  };
  const exportCsv = () => {
    if (!data) return;
    const rows: (string | number)[][] = [
      [t(key('csvPeriod')), formatPeriodRange(data), t(key('timezone'))],
      [],
      [t('erp271'), t('erp272'), t(key('csvChange'))],
      ...metrics.map(metric => [t(key(metric)), data.summary[metric], data.comparison[metric] === null ? '' : data.comparison[metric]!]),
      [],
      [t(key('csvBucket')), t(key('netRevenue')), t(key('netBankCash')), t(key('totalOrders'))],
      ...data.revenueSeries.map(row => [row.bucket, row.netRevenue, row.netBankCash, row.orderCount]),
      [],
      [t(key('category')), t(key('netRevenue')), t(key('unitsSold'))],
      ...data.revenueByCategory.map(row => [t(key(row.category)), row.revenue, row.unitsSold]),
      [],
      [t(key('top')), t(key('unitsSold')), t(key('netRevenue')), t(key('stock'))],
      ...data.topProducts.map(row => [locale === 'vi' ? row.titleVi : row.titleEn || row.titleVi, row.unitsSold, row.revenue, row.currentStock]),
      ...(data.qrFunnel ? [
        [],
        [t('erpAnalyticsQrFunnel'), t('erpAnalyticsQrCreated'), t('erpAnalyticsQrPaid'), t('erpAnalyticsQrExpired'), t('erpAnalyticsQrRate')],
        [formatPeriodRange(data), data.qrFunnel.createdQrOrders, data.qrFunnel.paidOrders, data.qrFunnel.expiredOrders, `${data.qrFunnel.conversionRate}%`],
      ] : []),
      ...(data.customerMetrics ? [
        [],
        [t('erpAnalyticsCustomers'), t('erpAnalyticsNewCust'), t('erpAnalyticsRetCust'), t('erpAnalyticsRepeatRate'), t('erpAnalyticsFreeShipRate')],
        [formatPeriodRange(data), data.customerMetrics.newCustomers, data.customerMetrics.returningCustomers, `${data.customerMetrics.repeatRate}%`, `${data.customerMetrics.freeShipRate}%`],
      ] : []),
      ...(data.promotionMetrics ? [
        [],
        [t('erpAnalyticsPromos'), t('erpAnalyticsVoucherOrders'), t('erpAnalyticsPointsOrders'), t('erpAnalyticsTotalDiscount'), t('erpAnalyticsDiscountRatio')],
        [formatPeriodRange(data), data.promotionMetrics.voucherOrders, data.promotionMetrics.pointsOrders, data.promotionMetrics.totalDiscountAmount, `${data.promotionMetrics.discountRevenueRatio}%`],
      ] : []),
    ];
    saveFile(
      new Blob(['\uFEFF' + rows.map(row => row.map(csvCell).join(',')).join('\r\n')], { type: 'text/csv;charset=utf-8' }),
      csvFileName(data),
    );
    emitToast({ message: t('erpToastExported'), tone: 'celestial' });
  };
  return <section className="erp-analytics" aria-label={t(key('title'))}>
    <div className="erp-heading">
      <h2>{t(key('title'))}</h2>
      <Button variant="secondary" disabled={!data || resource.loading} onClick={exportCsv}>
        {t(key('exportCsv'))}
      </Button>
    </div>
    <div className="erp-actions erp-filter-bar analytics-filters">
      <label>
        {t(key('year'))}
        <select
          className="ww-input"
          aria-label={t(key('year'))}
          value={query.year !== undefined ? String(query.year) : ''}
          onChange={event => {
            const picked = event.target.value;
            setRangeError('');
            const year = picked ? Number(picked) : currentVnYear();
            setFromInput('');
            setToInput('');
            const nextQuery = { year };
            setQuery(nextQuery);
            syncUrl(nextQuery);
          }}
        >
          {query.year === undefined && <option value="">{t(key('chooseYear'))}</option>}
          {years.map(year => (
            <option key={year} value={String(year)}>{year}</option>
          ))}
        </select>
      </label>
      <form
        className="erp-actions erp-filter-bar analytics-date-form"
        onSubmit={event => {
          event.preventDefault();
          if (!fromInput || !toInput || fromInput > toInput) {
            setRangeError(t(key('invalidRange')));
            return;
          }
          const diffDays = Math.round((Date.parse(`${toInput}T00:00:00Z`) - Date.parse(`${fromInput}T00:00:00Z`)) / 86400000) + 1;
          if (diffDays > 1826) {
            setRangeError(t(key('invalidRange')));
            return;
          }
          setRangeError('');
          const nextQuery = { from: fromInput, to: toInput };
          setQuery(nextQuery);
          syncUrl(nextQuery);
        }}
      >
        <div className="ww-field">
          <label htmlFor="analytics-date-from">{t(key('from'))}</label>
          <DatePickerInput
            id="analytics-date-from"
            mode="date"
            aria-label={t(key('from'))}
            value={fromInput}
            max={toInput || undefined}
            onValueChange={next => {
              setFromInput(next);
              setRangeError('');
            }}
          />
        </div>
        <div className="ww-field">
          <label htmlFor="analytics-date-to">{t(key('to'))}</label>
          <DatePickerInput
            id="analytics-date-to"
            mode="date"
            aria-label={t(key('to'))}
            value={toInput}
            min={fromInput || undefined}
            onValueChange={next => {
              setToInput(next);
              setRangeError('');
            }}
          />
        </div>
        <Button type="submit" variant="secondary">
          {t(key('applyRange'))}
        </Button>
      </form>
    </div>
    {rangeError && <p role="alert" className="ww-error">{rangeError}</p>}
    <ErpState error={resource.error} retry={resource.retry} />
    <BoneSkeleton
      name="erp-analytics-charts"
      surface="erp"
      loading={resource.loading}
      fixture={<ErpAnalyticsFixture />}
    >
      {data && !resource.loading && !resource.error && <>
        <p className="analytics-period">
          <span>{formatPeriodRange(data)}</span>
          <span>{t(key('timezone'))}</span>
        </p>
        <dl className="analytics-summary">
          {metrics.map((metric, idx) => <div key={metric} style={{ '--sum-delay': `${idx * 35}ms` } as CSSProperties}>
            <dt>{t(key(metric))}</dt>
            <dd>{metric === 'netRevenue' || metric === 'netBankCash' || metric === 'averageOrderValue' ? money(data.summary[metric]) : data.summary[metric].toLocaleString(locale)}</dd>
            <dd className="analytics-change">{data.comparison[metric] === null ? t(key('noComparison')) : `${data.comparison[metric]! > 0 ? '+' : ''}${data.comparison[metric]!.toLocaleString(locale, { maximumFractionDigits: 2 })}% (${t(key('previous'))})`}</dd>
          </div>)}
        </dl>
        {!data.summary.totalOrders && <p className="erp-panel" role="status">{t(key('empty'))}</p>}
        <AnalyticsPlots key={cacheKey} data={data} />
      </>}
    </BoneSkeleton>
  </section>;
}

function AnalyticsPlots({ data }: { data: AdminAnalytics }) {
  const { t, locale } = useLocale();
  const [selected, setSelected] = useState<number | null>(null);
  const [chartMode, setChartMode] = useState<'revenue' | 'orders'>('revenue');
  const money = (value: number) => `${value.toLocaleString(locale)} ₫`;
  const percent = (value: number, total: number) => `${(total ? value * 100 / total : 0).toLocaleString(locale, { maximumFractionDigits: 1 })}%`;
  const date = (bucket: string) => new Date(`${bucket.length === 7 ? `${bucket}-01` : bucket}T00:00:00Z`).toLocaleDateString(locale, { timeZone: 'UTC', year: 'numeric', month: 'short', ...(bucket.length === 10 ? { day: 'numeric' as const } : {}) });
  const series = data.revenueSeries;
  const peak = Math.max(0, ...series.map(row => chartMode === 'revenue' ? row.netRevenue : row.orderCount));
  const scaleMax = Math.max(1, peak);
  const barColor = chartMode === 'revenue' ? 'var(--accent-gold)' : 'var(--accent-celestial)';
  const step = 920 / Math.max(1, series.length);
  const x = (index: number) => 40 + step * (index + 0.5);
  const y = (value: number) => 220 - (value / scaleMax * 200);
  const points = series.map((row, i) => {
    const val = chartMode === 'revenue' ? row.netRevenue : row.orderCount;
    return { row, index: i, cx: x(i), cy: y(val), val };
  });
  const linePath = points
    .map((point, idx) => `${idx === 0 ? 'M' : 'L'} ${point.cx} ${point.cy}`)
    .join(' ');
  const active = selected === null ? null : series[selected];
  const orderedCategories = [...data.revenueByCategory].sort(
    (a, b) => (a.category === 'OTHER' ? 1 : 0) - (b.category === 'OTHER' ? 1 : 0),
  );
  const categoryUnit = (category: AdminAnalytics['revenueByCategory'][number]['category']) =>
    category === 'COMBO' ? t(key('comboUnitsSold')) : category === 'OTHER' ? t(key('otherUnitsSold')) : t(key('unitsSold'));
  const totalCategory = orderedCategories.reduce((sum, row) => sum + row.revenue, 0);
  const maxCategory = Math.max(1, ...orderedCategories.map(row => row.revenue));
  const maxUnits = Math.max(1, ...data.topProducts.map(row => row.unitsSold));
  return <>
    <section className="erp-panel analytics-timeline">
      <div className="analytics-timeline-head">
        <h3>{t(key('timeline'))}</h3>
        <div className="erp-actions" role="group" aria-label={t(key('timeline'))}>
          <button
            type="button"
            className="analytics-mode-btn"
            aria-pressed={chartMode === 'revenue'}
            onClick={() => setChartMode('revenue')}
          >
            {t(key('netRevenue'))}
          </button>
          <button
            type="button"
            className="analytics-mode-btn"
            aria-pressed={chartMode === 'orders'}
            onClick={() => setChartMode('orders')}
          >
            {t(key('totalOrders'))}
          </button>
        </div>
      </div>
      <div className="analytics-legend">
        <span style={{ color: barColor }}>
          {chartMode === 'revenue' ? `${t(key('netRevenue'))} (₫)` : t(key('totalOrders'))}
        </span>
        {peak > 0 && (
          <span className="ww-muted">
            {t(key('peak'))}: {chartMode === 'revenue' ? money(peak) : peak.toLocaleString(locale)}
          </span>
        )}
      </div>
      <svg viewBox="0 0 1000 260" preserveAspectRatio="none" className="analytics-svg" role="group" aria-label={t(key('timeline'))}>
        {[0, 1, 2, 3, 4].map(i => <line key={i} x1="40" x2="960" y1={20 + i * 50} y2={20 + i * 50} stroke="var(--border-subtle)" />)}
        {selected !== null && series[selected] && (
          <line className="analytics-crosshair" x1={x(selected)} x2={x(selected)} y1="14" y2="224" />
        )}
        {points.length > 1 && (
          <path
            key={chartMode}
            className="analytics-line"
            d={linePath}
            stroke={barColor}
          />
        )}
        {points.map((point) => {
          const isSelected = selected === point.index;
          const size = isSelected ? 9 : 7;
          return (
            <rect
              key={`${chartMode}:${point.row.bucket}`}
              className="analytics-point"
              data-active={isSelected ? 'true' : undefined}
              x={point.cx - size / 2}
              y={point.cy - size / 2}
              width={size}
              height={size}
              fill={isSelected ? barColor : 'var(--bg-surface)'}
              stroke={barColor}
              strokeWidth="2"
            />
          );
        })}
        {series.map((row, i) => <rect key={row.bucket} className="analytics-hit" x={40 + i * step} y="10" width={step} height="220" tabIndex={0} role="button" aria-label={`${date(row.bucket)}: ${money(row.netRevenue)}, ${row.orderCount} ${t(key('totalOrders'))}`} onMouseEnter={() => setSelected(i)} onFocus={() => setSelected(i)} onClick={() => setSelected(i)} onKeyDown={event => { if (event.key === 'Enter' || event.key === ' ') { event.preventDefault(); setSelected(i); } }} />)}
      </svg>
      <div className="analytics-axis"><span>{date(series[0].bucket)}</span><span>{date(series[series.length - 1].bucket)}</span></div>
      <div className="analytics-tooltip" role="status" aria-live="polite">
        {active ? (
          <>
            <strong>{date(active.bucket)}</strong>
            <span>{t(key('netRevenue'))}: {money(active.netRevenue)}</span>
            <span>{t(key('netBankCash'))}: {money(active.netBankCash)}</span>
            <span>{active.orderCount} {t(key('totalOrders'))}</span>
          </>
        ) : (
          <span>{t(key('hover'))}</span>
        )}
      </div>
    </section>
    <div className="analytics-columns">
      <section className="erp-panel"><h3>{t(key('status'))}</h3>
        <svg viewBox="0 0 500 30" preserveAspectRatio="none" className="analytics-stacked" role="img" aria-label={t(key('status'))}>
          {data.ordersByStatus.map((row, i, rows) => <rect key={row.status} className="analytics-hbar" style={{ '--bar-delay': `${i * 45}ms` } as CSSProperties} x={rows.slice(0, i).reduce((sum, r) => sum + r.orderCount, 0) / Math.max(1, data.summary.totalOrders) * 500} width={row.orderCount / Math.max(1, data.summary.totalOrders) * 500} height="30" fill={`var(${colors[i]})`}><title>{t(key(row.status))}: {row.orderCount}</title></rect>)}
        </svg>
        <ul className="analytics-list">{data.ordersByStatus.map((row, i) => <li key={row.status}><span><i style={{ background: `var(${colors[i]})` }} />{t(key(row.status))}</span><span><span className="analytics-metric-inline"><span>{row.orderCount}</span><span>{percent(row.orderCount, data.summary.totalOrders)}</span></span><small>{money(row.totalAmount)}</small></span></li>)}</ul>
      </section>
      <section className="erp-panel"><h3>{t(key('category'))}</h3>
        <ul className="analytics-list">{orderedCategories.map((row, idx) => {
          const unit = categoryUnit(row.category);
          return <li className="analytics-bar-row" key={row.category}><div><span>{t(key(row.category))}</span><span className="analytics-metric-inline"><span>{money(row.revenue)}</span><span>{percent(row.revenue, totalCategory)}</span></span></div><svg viewBox="0 0 500 8" preserveAspectRatio="none" role="img" aria-label={`${row.unitsSold} ${unit}`}><rect width="500" height="8" fill="var(--bg-elevated)" /><rect className="analytics-hbar" style={{ '--bar-delay': `${idx * 45}ms` } as CSSProperties} width={row.revenue / maxCategory * 500} height={8} fill="var(--accent-gold)" /></svg><small>{row.unitsSold.toLocaleString(locale)} {unit}</small></li>;
        })}</ul>
      </section>
    </div>
    <section className="erp-panel"><h3>{t(key('top'))}</h3>
      {!data.topProducts.length && <p>{t(key('emptyProducts'))}</p>}
      <ol className="analytics-list analytics-products">{data.topProducts.map((row, idx) => <li className="analytics-bar-row" key={row.productId}><div><strong>{locale === 'vi' ? row.titleVi : row.titleEn || row.titleVi}</strong><span className="analytics-metric-inline"><span>{row.unitsSold.toLocaleString(locale)} {t(key('unitsSold'))}</span><span>{money(row.revenue)}</span></span></div><svg viewBox="0 0 500 6" preserveAspectRatio="none" role="img" aria-label={`${row.unitsSold} ${t(key('unitsSold'))}`}><rect width="500" height="6" fill="var(--bg-elevated)" /><rect className="analytics-hbar" style={{ '--bar-delay': `${idx * 45}ms` } as CSSProperties} width={row.unitsSold / maxUnits * 500} height={6} fill="var(--accent-celestial)" /></svg><small className={row.lowStock ? 'analytics-low-stock' : ''}>{t(key('stock'))}: {row.currentStock.toLocaleString(locale)}{row.lowStock && ` (${t(key('lowStock'))})`}</small></li>)}</ol>
    </section>
    {(data.qrFunnel || data.customerMetrics || data.promotionMetrics) && (
      <div className="analytics-insights-grid">
        {data.qrFunnel && (
          <section className="erp-panel">
            <h3>{t('erpAnalyticsQrFunnel')}</h3>
            <ul className="analytics-list tabular-nums">
              <li><span>{t('erpAnalyticsQrCreated')}</span><strong>{data.qrFunnel.createdQrOrders.toLocaleString(locale)}</strong></li>
              <li><span>{t('erpAnalyticsQrPaid')}</span><strong style={{ color: 'var(--accent-celestial)' }}>{data.qrFunnel.paidOrders.toLocaleString(locale)}</strong></li>
              <li><span>{t('erpAnalyticsQrExpired')}</span><strong style={{ color: 'var(--accent-error)' }}>{data.qrFunnel.expiredOrders.toLocaleString(locale)}</strong></li>
              <li><span>{t('erpAnalyticsQrRate')}</span><strong style={{ color: 'var(--accent-gold)' }}>{data.qrFunnel.conversionRate}%</strong></li>
            </ul>
          </section>
        )}
        {data.customerMetrics && (
          <section className="erp-panel">
            <h3>{t('erpAnalyticsCustomers')}</h3>
            <ul className="analytics-list tabular-nums">
              <li><span>{t('erpAnalyticsNewCust')}</span><strong>{data.customerMetrics.newCustomers.toLocaleString(locale)}</strong></li>
              <li><span>{t('erpAnalyticsRetCust')}</span><strong>{data.customerMetrics.returningCustomers.toLocaleString(locale)}</strong></li>
              <li><span>{t('erpAnalyticsRepeatRate')}</span><strong style={{ color: 'var(--accent-celestial)' }}>{data.customerMetrics.repeatRate}%</strong></li>
              <li><span>{t('erpAnalyticsFreeShipRate')}</span><strong style={{ color: 'var(--accent-gold)' }}>{data.customerMetrics.freeShipRate}% ({data.customerMetrics.freeShipOrders})</strong></li>
            </ul>
          </section>
        )}
        {data.promotionMetrics && (
          <section className="erp-panel">
            <h3>{t('erpAnalyticsPromos')}</h3>
            <ul className="analytics-list tabular-nums">
              <li><span>{t('erpAnalyticsVoucherOrders')}</span><strong>{data.promotionMetrics.voucherOrders.toLocaleString(locale)}</strong></li>
              <li><span>{t('erpAnalyticsPointsOrders')}</span><strong>{data.promotionMetrics.pointsOrders.toLocaleString(locale)}</strong></li>
              <li><span>{t('erpAnalyticsTotalDiscount')}</span><strong style={{ color: 'var(--accent-rose)' }}>{money(data.promotionMetrics.totalDiscountAmount)}</strong></li>
              <li><span>{t('erpAnalyticsDiscountRatio')}</span><strong>{data.promotionMetrics.discountRevenueRatio}%</strong></li>
            </ul>
            {data.promotionMetrics.topVouchers.length > 0 && (
              <div className="analytics-top-vouchers">
                <p className="ww-muted">{t('erpAnalyticsTopVouchers')}</p>
                <ul className="analytics-list tabular-nums">
                  {data.promotionMetrics.topVouchers.map(v => (
                    <li key={v.voucherId}>
                      <strong>{v.code}</strong>
                      <span>{v.uses}× · {money(v.totalDiscount)}</span>
                    </li>
                  ))}
                </ul>
              </div>
            )}
          </section>
        )}
      </div>
    )}
  </>;
}
