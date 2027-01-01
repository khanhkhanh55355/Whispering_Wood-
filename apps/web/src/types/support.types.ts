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
export interface MessageQuery { limit?: number; before?: string }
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
export interface CreatedTicket extends SupportConversation { isTicketWindowOpen: true; guestTicketToken?: string | null }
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
export interface MediaUploadSignature {
  uploadUrl: string; resourceType: 'image' | 'video'; cloudName: string; apiKey: string;
  params: { folder: string; public_id: string; overwrite: false; allowed_formats: string; timestamp: number; tags?: string; upload_preset?: string };
  signature: string; expiresAt: ISODate; declaredSizeBytes: number;
}
export interface StaffDashboard { awaitingConfirmation: number; lateOrders: number; openLiveChats: number; openTickets: number }
export interface StaffOrderQuery { page?: number; limit?: number; status?: OrderStatus; q?: string; overdueEta?: boolean; from?: string; to?: string }
export interface OrderSavedViewCounts { all: number; PAID: number; WAITING_RESTOCK: number; PACKING: number; PENDING_RECONCILE: number; overdueEta: number }
export interface BulkConfirmResult { confirmedIds: string[]; confirmedOrders: StaffOrder[]; skipped: { id: string; reason: string }[] }
export interface ConversationContext {
  isIdentityVerified: boolean;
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
export interface StaffInventoryQuery { page?: number; limit?: number; q?: string; stockMode?: StockMode }
export interface StaffInventoryItem {
  id: string; sku: string; nameVi: string; nameEn: string | null;
  price: Vnd; salePrice: Vnd | null; saleStartAt: ISODate | null; saleEndAt: ISODate | null; effectivePrice: Vnd; isOnSale: boolean;
  stockQuantity: number; lowStockThreshold?: number; allowOrder: boolean;
  isPreOrder: boolean; isActive: boolean; etaText: string | null; etaDate: ISODate | null; stockMode: StockMode;
  product: { id: string; slug?: string; titleVi: string; titleEn: string; isPublished?: boolean; coverUrl?: string | null };
}
export interface StaffProductQuery { page?: number; limit?: number; q?: string; category?: string; isPublished?: boolean }
export interface StaffProductVariant extends ProductVariant { effectivePrice: Vnd; isOnSale: boolean; stockMode: StockMode }
export interface StaffProduct extends Omit<Product, 'studio' | 'translations' | 'tags' | 'title' | 'shortSummary' | 'storyMarkdown' | 'contentLocale'> {
  category: Category;
  media: ProductMedia[];
  variants: StaffProductVariant[];
  studio?: Product['studio'];
  translations?: ProductTranslation[];
  tags?: Product['tags'];
  title?: string;
  shortSummary?: string | null;
  storyMarkdown?: string | null;
  contentLocale?: Product['contentLocale'];
}
export interface StaffProductDetail extends Omit<StaffProduct, 'tags' | 'translations'> {
  translations: ProductTranslation[];
  tags: { tagId: string; tag: { id: string; slug: string; nameVi: string; nameEn: string | null } }[];
}
