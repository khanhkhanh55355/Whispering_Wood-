import { requestTurnstile } from '../turnstile';
import { requestStepUpTotp } from '../stepUpTotp';
import type { ApiSuccess, ApiFailure } from '@/types/common.types';

export class AppError extends Error {
  pendingOrders?: import('@/types/orders.types').PendingOrder[];
  constructor(public code: string, message: string, public status = 0,
    public details?: ApiFailure['error']['details'], public retryAfter?: number) {
    super(message); this.name = 'AppError';
  }
}
export type Query = object;
// Coalesce concurrent reads only; never retain resolved data or share a read across mutations.
const inFlightGets = new Map<string, Promise<ApiSuccess<unknown>>>();
export interface ApiOptions extends Omit<RequestInit, 'body'> {
  body?: unknown; query?: Query; guestChatToken?: string | null; guestOrderToken?: string | null; guestTicketToken?: string | null;
  quiet?: boolean; binary?: boolean; antiBot?: string;
}
export function queryString(query?: Query) {
  const params = new URLSearchParams();
  for (const [key, value] of Object.entries(query ?? {})) {
    if (value !== undefined && value !== null) {
      for (const part of Array.isArray(value) ? value : [value]) params.append(key, String(part));
    }
  }
  return params.size ? `?${params}` : '';
}
function report(error: AppError, quiet?: boolean) {
  if (typeof window !== 'undefined' && !quiet && !['PENDING_ORDER_LIMIT', 'REVIEW_ALREADY_EXISTS', 'REVIEW_PURCHASE_REQUIRED'].includes(error.code)) window.dispatchEvent(new CustomEvent('ww:api-error', { detail: error }));
  return error;
}
function resolveApiBase(): string | undefined {
  const configured = process.env.NEXT_PUBLIC_API_URL?.replace(/\/$/, '');
  if (!configured) return undefined;
  if (typeof window === 'undefined' && configured.startsWith('/')) {
    const proxy = (process.env.API_PROXY_TARGET || process.env.SSR_API_PROXY_TARGET)?.replace(/\/$/, '');
    if (proxy) return `${proxy}${configured}`;
  }
  return configured;
}
/** All HTTP traffic, including signed media uploads, passes through this module. */
export async function api(path: string, options: ApiOptions & { binary: true }): Promise<Blob>;
export async function api<T>(path: string, options?: ApiOptions): Promise<ApiSuccess<T>>;
export async function api<T>(path: string, options: ApiOptions = {}): Promise<ApiSuccess<T> | Blob> {
  if (options.method && options.method !== 'GET') inFlightGets.clear();
  const { body, query, guestChatToken, guestOrderToken, guestTicketToken, quiet, binary, antiBot, ...init } = options;
  const base = resolveApiBase();
  if (!base) throw report(new AppError('API_NOT_CONFIGURED', 'Chưa cấu hình kết nối cửa hàng.'), quiet);
  const headers = new Headers(init.headers);
  const action = antiBot ?? ({ '/auth/register': 'register', '/auth/forgot-password': 'forgot_password' } as Record<string, string>)[path];
  if (action && init.method === 'POST') {
    try { const token = await requestTurnstile(action); if (token) headers.set('x-turnstile-token', token); }
    catch { throw report(new AppError('TURNSTILE_REJECTED', 'Vui lòng hoàn tất xác minh để tiếp tục.'), quiet); }
  }
  if (guestChatToken) headers.set('x-guest-chat-token', guestChatToken);
  if (guestOrderToken) headers.set('x-guest-order-token', guestOrderToken);
  if (guestTicketToken) headers.set('x-guest-ticket-token', guestTicketToken);
  const raw = body instanceof Blob || body instanceof FormData || typeof body === 'string';
  if (body !== undefined && !raw) headers.set('Content-Type', 'application/json');
  let response: Response;
  try {
    response = await fetch(`${base}${path}${queryString(query)}`, {
      ...init, cache: 'no-store', credentials: 'include', headers,
      body: body === undefined ? undefined : raw ? body as BodyInit : JSON.stringify(body),
    });
  } catch (cause) {
    if (cause instanceof Error && cause.name === 'AbortError') throw cause;
    throw report(new AppError('NETWORK_ERROR', 'Không kết nối được. Kiểm tra mạng rồi thử lại.'), quiet);
  }
  if (response.ok && binary) return response.blob();
  const result = await response.json().catch(() => null);
  if (result?.error?.code === 'TURNSTILE_REQUIRED' && !headers.has('x-turnstile-token')) {
    const adaptiveAction = path === '/auth/login' || path === '/auth/admin/login' ? 'login' : path === '/orders' ? 'checkout' : path === '/support/live-chat/session' ? 'live_chat' : path.endsWith('/back-in-stock') ? 'back_in_stock' : undefined;
    if (adaptiveAction) {
      const token = await requestTurnstile(adaptiveAction);
      if (token) { headers.set('x-turnstile-token', token); return api<T>(path, { ...options, headers, antiBot: '' }); }
    }
  }
  if (result?.error?.code === 'STEP_UP_TOTP_REQUIRED' && !headers.has('x-step-up-totp')) {
    try {
      const code = await requestStepUpTotp();
      if (code) {
        headers.set('x-step-up-totp', code);
        return api<T>(path, { ...options, headers, antiBot: '' });
      }
    } catch {
      /* User cancelled step-up prompt; fall through and surface the API error. */
    }
  }
  if (!response.ok || !result || result.success !== true) {
    const error = new AppError(result?.error?.code ?? 'INVALID_RESPONSE',
      result?.error?.message ?? 'Cửa hàng chưa thể xử lý yêu cầu. Vui lòng thử lại.', response.status,
      result?.error?.details, Number(response.headers.get('Retry-After')) || undefined);
    if (Array.isArray(result?.error?.pendingOrders)) error.pendingOrders = result.error.pendingOrders;
    throw report(error, quiet);
  }
  return result as ApiSuccess<T>;
}
export const get = <T>(path: string, query?: Query, options?: ApiOptions): Promise<ApiSuccess<T>> => {
  if (typeof window === 'undefined' || options) return api<T>(path, { ...options, query });
  const key = `${path}${queryString(query)}`;
  const pending = inFlightGets.get(key);
  if (pending) return pending as Promise<ApiSuccess<T>>;
  const request = api<T>(path, { query }).finally(() => {
    if (inFlightGets.get(key) === request) inFlightGets.delete(key);
  });
  inFlightGets.set(key, request as Promise<ApiSuccess<unknown>>);
  return request;
};
export const post = <T>(path: string, body?: unknown, options?: ApiOptions) => api<T>(path, { ...options, method: 'POST', body });
export const patch = <T>(path: string, body: unknown) => api<T>(path, { method: 'PATCH', body });
export const put = <T>(path: string, body: unknown) => api<T>(path, { method: 'PUT', body });
export const remove = <T = null>(path: string, body?: unknown) => api<T>(path, { method: 'DELETE', body });
export const segment = (value: string) => encodeURIComponent(value);

export async function uploadSignedMedia(signature: import('@/types/support.types').MediaUploadSignature, file: File) {
  const url = new URL(signature.uploadUrl);
  if (url.protocol !== 'https:' || url.hostname !== 'api.cloudinary.com') throw new AppError('INVALID_UPLOAD_URL', 'Địa chỉ tải tệp không hợp lệ.');
  const form = new FormData();
  for (const [key, value] of Object.entries(signature.params)) form.set(key, String(value));
  form.set('api_key', signature.apiKey); form.set('signature', signature.signature); form.set('file', file);
  let response: Response;
  try { response = await fetch(url, { method: 'POST', body: form, credentials: 'omit' }); }
  catch { throw new AppError('NETWORK_ERROR', 'Không tải được tệp. Vui lòng thử lại.'); }
  const result = await response.json().catch(() => null);
  if (!response.ok || typeof result?.secure_url !== 'string') throw new AppError('UPLOAD_FAILED', 'Không tải được tệp. Vui lòng thử lại.', response.status);
  const media = new URL(result.secure_url);
  if (media.protocol !== 'https:' || media.hostname !== 'res.cloudinary.com') throw new AppError('INVALID_MEDIA_URL', 'Tệp trả về không hợp lệ.');
  return media.href;
}
