export type Locale = 'vi' | 'en' | 'zh' | 'ko';
export type Role = 'MEMBER' | 'STAFF' | 'ADMIN';
export type MemberTier = 'STANDARD' | 'VIP';
/** Serialized UTC timestamp, or YYYY-MM-DD for calendar dates. */
export type ISODate = string;
/** Integer VNĐ: per-order values fit PostgreSQL Int; report totals may be larger safe integers. */
export type Vnd = number;
export interface Pagination { page: number; limit: number; total: number }
export interface ApiSuccess<T> { success: true; data: T; meta?: Pagination; counts?: Record<string, number> }
export interface ApiFailure {
  success: false;
  error: { code: string; message: string; details?: { field?: string; issue: string }[] };
}
export type ApiResponse<T> = ApiSuccess<T> | ApiFailure;
