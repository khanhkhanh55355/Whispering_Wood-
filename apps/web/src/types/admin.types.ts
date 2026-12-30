import type { ISODate, Vnd } from './common.types';
import type { OrderStatus } from './orders.types';
import type { MediaSignRequest } from './support.types';

export type AdminMediaScope = 'product' | 'banner' | 'category' | 'certificate' | 'post';

export interface AdminMediaSignRequest { mimeType: MediaSignRequest['mimeType']; sizeBytes: number; scope?: AdminMediaScope; productId?: string }

export interface RestockQueueItem {
  id: string; productId?: string; productTitleVi?: string; productTitleEn?: string;
  sku: string; nameVi: string; stockQuantity: number; lowStockThreshold: number;
  soldLast30Days?: number; daysOfCover?: number | null; backInStockWaitlistCount?: number;
}

export interface AdminDashboard {
  netRevenue: Vnd; netBankCash: Vnd; totalOrders: number; cancelledOrders: number; refundedOrders: number;
  /** Fractions from 0 to 1, not money values. */
  cancellationRate: number; refundRate: number; unmatchedPayments: number;
  lowStock: RestockQueueItem[];
  lowStockCount: number;
  restockQueue?: RestockQueueItem[];
  lateOrders: { id: string; orderCode: string; status: OrderStatus; expectedEtaDate: ISODate | null; expectedEtaText: string | null }[];
  lateOrdersCount: number;
}

export type AnalyticsRange = '7d' | '30d' | '90d' | '12m';

export type AnalyticsRangeMode = AnalyticsRange | 'year' | 'custom';

export interface AnalyticsQuery {
  range?: AnalyticsRange;
  year?: number;
  from?: string;
  to?: string;
}

export interface AnalyticsSummary {
  netRevenue: number; netBankCash: number; totalOrders: number; completedOrders: number;
  cancelledOrders: number; refundedOrders: number; averageOrderValue: number;
}

export interface AdminAnalytics {
  range: AnalyticsRangeMode;
  year: number | null;
  from: string | null;
  to: string | null;
  granularity: 'day' | 'month';
  availableYears: number[];
  timeZone: 'Asia/Ho_Chi_Minh';
  period: { start: string; end: string; previousStart: string };
  summary: AnalyticsSummary;
  comparison: { [K in keyof AnalyticsSummary]: number | null };
  revenueSeries: { bucket: string; netRevenue: number; netBankCash: number; orderCount: number }[];
  ordersByStatus: { status: 'PENDING' | 'PROCESSING' | 'SHIPPING' | 'COMPLETED' | 'CANCELLED_REFUNDED'; orderCount: number; totalAmount: number }[];
  revenueByCategory: { category: 'TAROT' | 'ORACLE' | 'LENORMAND' | 'COMBO' | 'OTHER'; revenue: number; unitsSold: number }[];
  topProducts: { productId: string; titleVi: string; titleEn: string; unitsSold: number; revenue: number; currentStock: number; lowStock: boolean }[];
  qrFunnel?: { createdQrOrders: number; paidOrders: number; expiredOrders: number; conversionRate: number };
  customerMetrics?: { uniqueCustomers: number; newCustomers: number; returningCustomers: number; repeatRate: number; freeShipOrders: number; freeShipRate: number };
  promotionMetrics?: { voucherOrders: number; pointsOrders: number; totalDiscountAmount: number; totalPointsUsed: number; discountRevenueRatio: number; topVouchers: { voucherId: string; code: string; uses: number; totalDiscount: number; netRevenue: number }[] };
}
