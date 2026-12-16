import type { ISODate, Vnd } from './common.types';
import type { Address, CreateAddressRequest, UpdateAddressRequest, UserProfile } from './auth.types';
import type { Category, Product, ProductMedia, ProductTranslation, ProductVariant, StockMode } from './catalog.types';
import type { Order, OrderItem, OrderStatus, ShippingMethod } from './orders.types';

export type SupportType = 'LIVE_CHAT' | 'ORDER_TICKET';
export type TicketStatus = 'OPEN' | 'IN_PROGRESS' | 'RESOLVED' | 'CLOSED';
export interface LiveChatSessionRequest { contextProductId?: string; guestContact?: string }
export interface LiveChatSession { conversationId: string; guestSessionToken: string | null; status: TicketStatus }
export interface SupportMessageRequest { body: string; attachments?: string[] }
export interface TicketCredentials { contact?: string; guestOrderToken?: string }
export interface CreateTicketRequest extends SupportMessageRequest, TicketCredentials { orderCode: string; subject: string }
export interface TicketMessageRequest extends SupportMessageRequest, TicketCredentials {}
export interface MessageQuery extends TicketCredentials { limit?: number; before?: string }
export interface SupportMessage {
  id: string; conversationId: string; senderType: 'CUSTOMER' | 'STAFF' | 'SYSTEM'; senderId: string | null;
  body: string; attachments: string[] | null; createdAt: ISODate;
}
/** Session credentials are returned only by the session endpoint, never in conversation lists. */
export interface SupportConversation {
  id: string; type: SupportType; ticketCode: string | null; status: TicketStatus; userId: string | null;
  guestContact: string | null; contextProductId: string | null; orderId: string | null; assignedStaffId: string | null;
  subject: string | null; lastMessageAt: ISODate; createdAt: ISODate;
}
export interface CreatedTicket extends SupportConversation { isTicketWindowOpen: true }
export interface StaffConversation extends SupportConversation {
  participantType: 'MEMBER' | 'GUEST';
  displayName: string;
  lastMessage: Pick<SupportMessage, 'id' | 'senderType' | 'body' | 'attachments' | 'createdAt'> | null;
  contextProduct: { id: string; slug: string; titleVi: string; titleEn: string } | null;
  order: { orderCode: string; status: OrderStatus; completedAt: ISODate | null } | null;
  customer: { id: string; fullName: string; email: string; phone: string | null } | null;
  isTicketWindowOpen: boolean | null;
}
export interface InboxQuery { page?: number; limit?: number; type?: SupportType; status?: TicketStatus; q?: string }
export interface ConversationPatchRequest { status?: TicketStatus; assignedStaffId?: string | null }
export interface MediaSignRequest extends TicketCredentials {
  mimeType: 'image/jpeg' | 'image/png' | 'image/webp' | 'video/mp4' | 'video/webm';
  sizeBytes: number; conversationId?: string; purpose?: 'ticket' | 'review'; productId?: string;
}
export type AdminMediaScope = 'product' | 'banner' | 'category';
export interface AdminMediaSignRequest { mimeType: MediaSignRequest['mimeType']; sizeBytes: number; scope?: AdminMediaScope; productId?: string }
export interface MediaUploadSignature {
  uploadUrl: string; resourceType: 'image' | 'video'; cloudName: string; apiKey: string;
  params: { folder: string; public_id: string; overwrite: false; allowed_formats: string; timestamp: number; upload_preset?: string };
  signature: string; expiresAt: ISODate; declaredSizeBytes: number;
}
export interface StaffDashboard { awaitingConfirmation: number; lateOrders: number; openLiveChats: number; openTickets: number }
export interface StaffOrderQuery { page?: number; limit?: number; status?: OrderStatus; q?: string; overdueEta?: boolean; from?: string; to?: string }
export interface OrderSavedViewCounts { all: number; PAID: number; WAITING_RESTOCK: number; PACKING: number; PENDING_RECONCILE: number; overdueEta: number }
export interface BulkConfirmResult { confirmedIds: string[]; confirmedOrders: StaffOrder[]; skipped: { id: string; reason: string }[] }
export interface ConversationContext {
  conversationId: string;
  participantType: 'MEMBER' | 'GUEST';
  customer: { id: string; fullName: string; email: string; phone: string | null; tier: 'STANDARD' | 'VIP'; availablePoints: number; lifetimePoints: number; createdAt: ISODate } | null;
  guestContact: string | null;
  totalOrders: number;
  totalSpent: Vnd;
  recentOrders: { id: string; orderCode: string; status: OrderStatus; paymentStatus: string; finalAmount: Vnd; trackingCode: string | null; shippingMethod: ShippingMethod; createdAt: ISODate; completedAt: ISODate | null; isTicketWindowOpen: boolean }[];
}
export interface StaffOrder extends Order { items: OrderItem[] }
export interface ShippingInfoRequest {
  customerName?: string; customerPhone?: string; province?: string; district?: string; ward?: string; street?: string;
  shippingMethod?: ShippingMethod; reason: string;
}
export interface TrackingRequest { trackingCode: string }
export interface DelayEtaRequest { expectedEtaDate: ISODate; expectedEtaText: string; reason: string }
export interface StaffCustomer extends UserProfile { addresses: Address[] }
export interface StaffCustomerPatchRequest {
  fullName?: string; phone?: string | null; birthday?: ISODate | null; address?: CreateAddressRequest;
  addressId?: string; addressPatch?: UpdateAddressRequest; reason: string;
}
export interface StaffInventoryQuery { page?: number; limit?: number; q?: string }
export interface StaffInventoryItem {
  id: string; sku: string; nameVi: string; nameEn: string | null;
  price: Vnd; salePrice: Vnd | null; saleStartAt: ISODate | null; saleEndAt: ISODate | null; effectivePrice: Vnd; isOnSale: boolean;
  stockQuantity: number; allowOrder: boolean;
  isPreOrder: boolean; isActive: boolean; etaText: string | null; etaDate: ISODate | null; stockMode: StockMode;
  product: { id: string; titleVi: string; titleEn: string };
}
export interface StaffProductQuery { page?: number; limit?: number; q?: string; category?: string; isPublished?: boolean }
export interface StaffProductVariant extends ProductVariant { effectivePrice: Vnd; isOnSale: boolean; stockMode: StockMode }
export interface StaffProduct extends Product {
  category: Category;
  media: ProductMedia[];
  variants: StaffProductVariant[];
}
export interface StaffProductDetail extends Omit<StaffProduct, 'tags'> {
  translations: ProductTranslation[];
  tags: { tagId: string; tag: { id: string; slug: string; nameVi: string; nameEn: string } }[];
}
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
