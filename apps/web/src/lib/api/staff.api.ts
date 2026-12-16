import type * as S from '@/types/support.types';
import type { Order } from '@/types/orders.types';
import { api, get, post, patch, segment } from './client';
const order = (id: string) => `/staff/orders/${segment(id)}`;
const conversation = (id: string) => `/staff/support/conversations/${segment(id)}`;
export const staffApi = {
  dashboard: () => get<S.StaffDashboard>('/staff/dashboard'),
  orders: (query?: S.StaffOrderQuery) => get<S.StaffOrder[]>('/staff/orders', query),
  exportOrders: (query?: S.StaffOrderQuery) => api('/staff/orders/export', { query, binary: true }),
  bulkConfirm: (orderIds: string[]) => post<S.BulkConfirmResult>('/staff/orders/bulk-confirm', { orderIds }),
  order: (id: string) => get<S.StaffOrder>(order(id)),
  confirm: (id: string) => post<S.StaffOrder>(`${order(id)}/confirm`, {}),
  pack: (id: string) => post<S.StaffOrder>(`${order(id)}/pack`, {}),
  tracking: (id: string, body: S.TrackingRequest) => post<S.StaffOrder>(`${order(id)}/tracking`, body),
  dispatch: (id: string) => post<S.StaffOrder>(`${order(id)}/dispatch`, {}),
  complete: (id: string) => post<Order>(`${order(id)}/complete`, {}),
  shippingInfo: (id: string, body: S.ShippingInfoRequest) => patch<S.StaffOrder>(`${order(id)}/shipping-info`, body),
  delayEta: (id: string, body: S.DelayEtaRequest) => post<S.StaffOrder>(`${order(id)}/delay-eta`, body),
  inventory: (query?: S.StaffInventoryQuery) => get<S.StaffInventoryItem[]>('/staff/inventory/status', query),
  products: (query?: S.StaffProductQuery) => get<S.StaffProduct[]>('/staff/products', query),
  product: (id: string) => get<S.StaffProductDetail>(`/staff/products/${segment(id)}`),
  customer: (id: string) => get<S.StaffCustomer>(`/staff/customers/${segment(id)}`),
  updateCustomer: (id: string, body: S.StaffCustomerPatchRequest) => patch<S.StaffCustomer>(`/staff/customers/${segment(id)}`, body),
  conversations: (query?: S.InboxQuery) => get<S.StaffConversation[]>('/staff/support/conversations', query),
  messages: (id: string, query?: S.MessageQuery) => get<S.SupportMessage[]>(`${conversation(id)}/messages`, query),
  conversationContext: (id: string) => get<S.ConversationContext>(`${conversation(id)}/context`),
  reply: (id: string, body: S.SupportMessageRequest) => post<S.SupportMessage>(`${conversation(id)}/messages`, body),
  updateConversation: (id: string, body: S.ConversationPatchRequest) => patch<S.SupportConversation>(conversation(id), body),
  replyAlias: (body: S.SupportMessageRequest & { conversationId: string }) => post<S.SupportMessage>('/staff/support/conversations', body),
  updateConversationAlias: (body: S.ConversationPatchRequest & { conversationId: string }) => patch<S.SupportConversation>('/staff/support/conversations', body),
};
