import type * as O from '@/types/orders.types';
import { get, post, patch, remove, segment, type ApiOptions } from './client';
function changed<T>(result: T) { if (typeof window !== 'undefined') window.dispatchEvent(new Event('ww:cart-updated')); return result; }
export const ordersApi = {
  cart: (options?: ApiOptions) => get<O.CloudCart>('/cart', undefined, options),
  saveCart: (body: O.CartWriteRequest) => post<O.CloudCart>('/cart', body).then(changed),
  updateCart: (body: O.CartPatchRequest) => patch<O.CloudCart>('/cart', body).then(changed),
  deleteCart: (body: O.CartDeleteRequest = {}) => remove<O.CloudCart>('/cart', body).then(changed),
  validate: (body: O.BasketRequest) => post<O.OrderPreview>('/cart/validate', body),
  preview: (body: O.BasketRequest) => post<O.OrderPreview>('/orders/preview', body),
  create: (body: O.CheckoutRequest, options?: { key?: string; guest?: boolean; guestOrderToken?: string }) => post<O.CreatedOrder>('/orders', body, { guestOrderToken: options?.guestOrderToken, headers: options?.key ? { 'Idempotency-Key': options.key } : undefined, antiBot: options?.guest ? 'checkout' : undefined }),
  detail: (code: string, guestOrderToken?: string, options?: ApiOptions) => get<O.OrderDetail>(`/orders/${segment(code)}`, undefined, { ...options, guestOrderToken }),
  lookup: (body: O.GuestOrderLookup) => post<O.OrderDetail>('/orders/lookup', body),
  cancel: (code: string, body: O.CancelOrderRequest = {}) => post<O.Order>(`/orders/${segment(code)}/cancel`, body),
  claimAccount: (code: string, body: O.ClaimAccountRequest, guestOrderToken?: string) => post<O.ClaimAccountResponse>(`/orders/${segment(code)}/claim-account`, body, { guestOrderToken }),
};
