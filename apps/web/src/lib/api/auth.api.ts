import type * as A from '@/types/auth.types';
import type { WishlistProduct } from '@/types/catalog.types';
import type { Locale } from '@/types/common.types';
import type { Order, OrderItem, OrderStatus } from '@/types/orders.types';
import { get, post, patch, remove, segment, type ApiOptions } from './client';
export const authApi = {
  register: (body: A.RegisterRequest) => post<A.UserProfile>('/auth/register', body),
  login: (body: A.LoginRequest) => post<A.AuthSession>('/auth/login', body, { quiet: true }),
  adminLogin: (body: A.LoginRequest) => post<A.AuthSession>('/auth/admin/login', body, { quiet: true }),
  google: (body: A.GoogleLoginRequest) => post<A.AuthSession>('/auth/google', body, { quiet: true }),
  verifyEmail: (body: A.TokenRequest) => post<A.UserProfile>('/auth/verify-email', body, { quiet: true }),
  forgotPassword: (body: A.EmailRequest) => post<{ message: string }>('/auth/forgot-password', body, { quiet: true }),
  resetPassword: (body: A.ResetPasswordRequest) => post<null>('/auth/reset-password', body, { quiet: true }),
  changePassword: (body: A.ChangePasswordRequest) => post<A.AuthSession>('/auth/change-password', body),
  setupTotp: () => post<A.TotpSetupResult>('/auth/totp/setup'),
  confirmTotp: (body: A.TotpConfirmRequest) => post<A.AuthSession>('/auth/totp/confirm', body, { quiet: true }),
  disableTotp: (body: A.TotpDisableRequest) => post<A.AuthSession>('/auth/totp/disable', body, { quiet: true }),
  regenerateRecoveryCodes: (body: A.TotpDisableRequest) => post<A.AuthSession>('/auth/totp/recovery-codes', body, { quiet: true }),
  logout: () => post<null>('/auth/logout'),
  session: (quiet = true) => get<A.UserProfile | null>('/auth/session', undefined, { quiet }),
  me: (quiet = false) => get<A.UserProfile>('/me', undefined, { quiet }),
  updateProfile: (body: A.UpdateProfileRequest) => patch<A.UserProfile>('/me', body),
  deleteAccount: (body: A.DeleteAccountRequest) => post<A.DeleteAccountResult>('/me/delete-account', body),
  addresses: () => get<A.Address[]>('/me/addresses'),
  createAddress: (body: A.CreateAddressRequest) => post<A.Address>('/me/addresses', body),
  updateAddress: (id: string, body: A.UpdateAddressRequest) => patch<A.Address>(`/me/addresses/${segment(id)}`, body),
  deleteAddress: (id: string) => remove(`/me/addresses/${segment(id)}`),
  orders: (query?: { page?: number; limit?: number; status?: OrderStatus }, options?: ApiOptions) => get<(Order & { items: OrderItem[] })[]>('/me/orders', query, options),
  points: (query?: { page?: number; limit?: number }) => get<A.MyPoints>('/me/points', query),
  wishlist: (locale: Locale = 'vi', options?: ApiOptions) => get<WishlistProduct[]>('/me/wishlist', { locale }, options),
  addWishlist: (productId: string) => post<{ id: string; productId: string; createdAt: string }>('/me/wishlist', { productId }),
  removeWishlist: (productId: string) => remove(`/me/wishlist/${segment(productId)}`),
};
