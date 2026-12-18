import type { ISODate, Locale, Vnd } from './common.types';
import type { StockMode } from './catalog.types';
import type { UserProfile } from './auth.types';

export type OrderStatus = 'PENDING_PAYMENT' | 'PENDING_RECONCILE' | 'PAID' | 'CONFIRMED' | 'WAITING_RESTOCK' | 'PACKING' | 'SHIPPING' | 'COMPLETED' | 'CANCELLED_EXPIRED' | 'CANCELLED_BY_USER' | 'CANCELLED_BY_ADMIN' | 'REFUNDED';
export type PaymentStatus = 'UNPAID' | 'RECONCILING' | 'PAID' | 'PARTIALLY_REFUNDED' | 'REFUNDED';
export type ShippingMethod = 'SPX_STANDARD' | 'EXPRESS_HCM';
export type DiscountSource = 'VOUCHER' | 'BIRTHDAY_USER' | 'BIRTHDAY_SHOP' | 'POINTS' | 'SALE_OFF' | 'VOUCHER_POINTS' | 'BIRTHDAY_USER_POINTS' | 'BIRTHDAY_SHOP_POINTS';
export type BasketItem = ({ variantId: string; comboId?: never } | { comboId: string; variantId?: never }) & { quantity: number; previousUnitPrice?: Vnd };
export interface PendingOrder { orderCode: string; finalAmount: Vnd; expiresAt: ISODate; itemCount: number }
/** One promotion (max 5% of eligible full-price subtotal), then points (max 5% of the same eligible subtotal); both respect remaining full-price value and Admin budget. */
export interface BasketRequest { items: BasketItem[]; shippingMethod?: ShippingMethod; voucherCode?: string; voucherCodes?: string[]; redeemPoints?: number; locale?: Locale }
export interface CheckoutRequest extends BasketRequest {
  customerName?: string; customerPhone?: string; customerEmail?: string; province?: string; district?: string; ward?: string; street?: string;
  customerNote?: string; extraContact?: string; acceptedPolicy: true; addressId?: string; saveAddress?: boolean; replaceAddressId?: string;
}
export interface PricedOrderItem {
  variantId: string; comboId: string | null; productTitle: string; variantName: string; unitPrice: Vnd; quantity: number; isSaleItem: boolean; stockModeAtBuy: StockMode;
  productId: string; categoryId: string; etaText: string | null; etaDate: ISODate | null;
}
export interface OrderPreview {
  items: PricedOrderItem[]; subtotal: Vnd; discountAmount: Vnd; discountSource: DiscountSource | null; voucherId: string | null; pointsUsed: number; finalAmount: Vnd;
  isFreeShipApplied: boolean; hasOrderItem: boolean; expectedEtaText: string | null; expectedEtaDate: ISODate | null; warnings: string[];
}
export interface OrderItem {
  id: string; orderId: string; variantId: string; comboId: string | null; productTitle: string; variantName: string; unitPrice: Vnd; quantity: number; isSaleItem: boolean; stockModeAtBuy: StockMode;
}
export interface Order {
  id: string; orderCode: string; userId: string | null; customerName: string; customerPhone: string; customerEmail: string | null;
  province: string; district: string; ward: string; street: string; customerNote: string | null; extraContact: string | null;
  shippingMethod: ShippingMethod; status: OrderStatus; paymentStatus: PaymentStatus; subtotal: Vnd; discountAmount: Vnd; discountSource: DiscountSource | null;
  voucherId: string | null; pointsUsed: number; finalAmount: Vnd; isFreeShipApplied: boolean; hasOrderItem: boolean;
  expectedEtaText: string | null; expectedEtaDate: ISODate | null; etaDelayReason: string | null; trackingCode: string | null; trackingUrl: string | null;
  locale: Locale; currency: string; exchangeRate: string; expiresAt: ISODate; paidAt: ISODate | null; shippedAt: ISODate | null; completedAt: ISODate | null; createdAt: ISODate; updatedAt: ISODate;
  isTicketWindowOpen: boolean;
}
export interface OrderDetail extends Order { items: OrderItem[]; guestOrderToken: string | null; qrUrl: string | null }
export interface CreatedOrder extends OrderDetail { qrUrl: string; warnings: string[]; message: string }
export interface GuestOrderLookup { orderCode: string; contact: string }
export interface CancelOrderRequest { contact?: string; guestOrderToken?: string }
export interface ClaimAccountRequest { password: string; guestOrderToken?: string }
export interface ClaimAccountResponse { user: UserProfile; order: Order & { items: OrderItem[] }; pointsAwarded: number; estimatedPoints: number; emailVerificationSent?: boolean }
export interface CloudCartItem { id: string; userId: string; variantId: string | null; comboId: string | null; quantity: number; updatedAt: ISODate }
export interface CloudCart { items: CloudCartItem[] }
export interface CartWriteRequest { items: BasketItem[] }
export interface CartPatchRequest { id: string; quantity: number }
export interface CartDeleteRequest { id?: string }
export interface SepayWebhookRequest {
  id: number; gateway: string; accountNumber: string; code?: string | null; content: string; transferType: 'in' | 'out'; transferAmount: Vnd; transactionDate: string;
  [key: string]: unknown;
}
export interface UnmatchedPayment {
  id: string; sepayTxId: string; amount: Vnd; content: string; rawPayload: unknown; status: 'UNMATCHED' | 'MATCHED' | 'IGNORED'; matchedOrderId: string | null;
  resolvedById: string | null; note: string | null; receivedAt: ISODate; resolvedAt: ISODate | null;
}
export type ManualMatchRequest = ({ unmatchedPaymentId: string; unmatchedPaymentIds?: never } | { unmatchedPaymentIds: string[]; unmatchedPaymentId?: never }) & { orderCode: string; reason: string };
export interface RefundRequest { amount: Vnd; refundReferenceId: string; reason: string; restoreVoucher?: boolean }
export interface RefundRecord { id: string; orderId: string; amount: Vnd; refundReferenceId: string; reason: string; pointsRevoked: number; createdById: string; createdAt: ISODate }
export interface PaymentJournalEntry { id: string; orderId: string; sepayTxId: string; amount: Vnd; content: string; rawPayload: unknown; paidAt: ISODate; createdAt: ISODate; order: { orderCode: string } }
export interface RefundJournalEntry extends RefundRecord { order: { orderCode: string } }
export interface OrderFinance { actualPaid: Vnd; totalRefunded: Vnd; refundableAmount: Vnd; returnedPoints: number }
