import type { AdminAnalytics, AnalyticsQuery, AnalyticsRange } from '../../src/types/support.types';

export function analyticsFixture(input: AnalyticsRange | AnalyticsQuery = '30d', empty = false): AdminAnalytics {
  const query: AnalyticsQuery = typeof input === 'string' ? { range: input } : input;
  let range: AdminAnalytics['range'] = query.range ?? '30d';
  let year: number | null = null;
  let from: string | null = null;
  let to: string | null = null;
  let granularity: 'day' | 'month' = range === '12m' ? 'month' : 'day';
  let buckets: string[];
  let start = '2026-11-10T17:00:00Z';
  let end = '2026-12-10T17:00:00Z';
  if (query.year !== undefined) {
    range = 'year';
    year = query.year;
    granularity = 'month';
    start = `${year - 1}-12-31T17:00:00Z`;
    end = `${year}-12-31T17:00:00Z`;
    buckets = Array.from({ length: 12 }, (_, i) => `${year}-${String(i + 1).padStart(2, '0')}`);
  } else if (query.from && query.to) {
    range = 'custom';
    from = query.from;
    to = query.to;
    const startMs = Date.parse(`${from}T00:00:00Z`);
    const endMs = Date.parse(`${to}T00:00:00Z`) + 86400000;
    const days = Math.max(1, Math.round((endMs - startMs) / 86400000));
    granularity = days > 90 ? 'month' : 'day';
    start = new Date(startMs - 7 * 3600000).toISOString();
    end = new Date(endMs - 7 * 3600000).toISOString();
    if (granularity === 'month') {
      const [fy, fm] = from.split('-').map(Number);
      const [ty, tm] = to.split('-').map(Number);
      buckets = [];
      let y = fy!, m = fm!;
      while (y < ty! || (y === ty! && m <= tm!)) {
        buckets.push(`${y}-${String(m).padStart(2, '0')}`);
        m += 1;
        if (m > 12) { m = 1; y += 1; }
      }
    } else {
      buckets = Array.from({ length: days }, (_, i) => new Date(startMs + i * 86400000).toISOString().slice(0, 10));
    }
  } else {
    const count = range === '12m' ? 12 : Number(range.slice(0, -1));
    buckets = Array.from({ length: count }, (_, i) =>
      range === '12m' ? `2026-${String(i + 1).padStart(2, '0')}` : new Date(Date.UTC(2026, 11, 10 - count + i + 1)).toISOString().slice(0, 10),
    );
  }
  const revenueSeries = buckets.map((bucket, i) => ({
    bucket,
    netRevenue: empty ? 0 : (i + 1) * 100000, netBankCash: empty ? 0 : (i + 1) * 110000, orderCount: empty ? 0 : i % 5 + 1,
  }));
  const netRevenue = revenueSeries.reduce((sum, row) => sum + row.netRevenue, 0);
  const totalOrders = revenueSeries.reduce((sum, row) => sum + row.orderCount, 0);
  const summary = { netRevenue, netBankCash: revenueSeries.reduce((sum, row) => sum + row.netBankCash, 0), totalOrders, completedOrders: totalOrders, cancelledOrders: 0, refundedOrders: 0, averageOrderValue: totalOrders ? Math.floor(netRevenue / totalOrders) : 0 };
  return {
    range, year, from, to, granularity, availableYears: [2026, 2025, 2024], timeZone: 'Asia/Ho_Chi_Minh', period: { start, end, previousStart: '2026-10-11T17:00:00Z' },
    summary, comparison: { netRevenue: empty ? null : 12.5, netBankCash: empty ? null : -3, totalOrders: null, completedOrders: null, cancelledOrders: null, refundedOrders: null, averageOrderValue: null },
    revenueSeries,
    ordersByStatus: ['PENDING', 'PROCESSING', 'SHIPPING', 'COMPLETED', 'CANCELLED_REFUNDED'].map(status => ({ status, orderCount: status === 'COMPLETED' ? totalOrders : 0, totalAmount: status === 'COMPLETED' ? netRevenue : 0 })) as AdminAnalytics['ordersByStatus'],
    revenueByCategory: ['TAROT', 'ORACLE', 'LENORMAND', 'COMBO', 'OTHER'].map((category, i) => ({ category, revenue: i === 0 ? netRevenue : 0, unitsSold: i === 0 ? totalOrders : 0 })) as AdminAnalytics['revenueByCategory'],
    topProducts: empty ? [] : Array.from({ length: 6 }, (_, i) => ({ productId: `product-${i}`, titleVi: `Bộ bài Khu Rừng ${i + 1}`, titleEn: `Whispering Forest Deck ${i + 1}`, unitsSold: 30 - i * 4, revenue: 3000000 - i * 400000, currentStock: i, lowStock: i < 3 })),
  };
}
