import type { MessageKey } from '@/lib/i18n';
import type { Pagination } from '@/types/common.types';
import type { Order, OrderItem, OrderStatus } from '@/types/orders.types';
import { authApi } from '@/lib/api/auth.api';

export type MemberOrderStatusGroup =
  | 'pending'
  | 'processing'
  | 'shipping'
  | 'completed'
  | 'cancelled';

export interface MemberStatusGroupConfig {
  key: MemberOrderStatusGroup;
  labelKey: MessageKey;
  statuses: readonly OrderStatus[];
}

export const MEMBER_ORDER_STATUS_GROUPS: readonly MemberStatusGroupConfig[] = [
  {
    key: 'pending',
    labelKey: 'memberStatusPending',
    statuses: ['PENDING_PAYMENT', 'PENDING_RECONCILE'],
  },
  {
    key: 'processing',
    labelKey: 'memberStatusProcessing',
    statuses: ['PAID', 'CONFIRMED', 'WAITING_RESTOCK', 'PACKING'],
  },
  {
    key: 'shipping',
    labelKey: 'memberStatusShipping',
    statuses: ['SHIPPING'],
  },
  {
    key: 'completed',
    labelKey: 'memberStatusCompleted',
    statuses: ['COMPLETED'],
  },
  {
    key: 'cancelled',
    labelKey: 'memberStatusCancelled',
    statuses: ['CANCELLED_EXPIRED', 'CANCELLED_BY_USER', 'CANCELLED_BY_ADMIN', 'REFUNDED'],
  },
];

export const MEMBER_ORDER_PROGRESS_STEPS: readonly {
  key: Exclude<MemberOrderStatusGroup, 'cancelled'>;
  labelKey: MessageKey;
}[] = [
  { key: 'pending', labelKey: 'memberStatusPending' },
  { key: 'processing', labelKey: 'memberStatusProcessing' },
  { key: 'shipping', labelKey: 'memberStatusShipping' },
  { key: 'completed', labelKey: 'memberStatusCompleted' },
];

const GROUP_BY_KEY = new Map<string, MemberStatusGroupConfig>(
  MEMBER_ORDER_STATUS_GROUPS.map((group) => [group.key, group]),
);

const GROUP_BY_STATUS = new Map<OrderStatus, MemberOrderStatusGroup>(
  MEMBER_ORDER_STATUS_GROUPS.flatMap((group) =>
    group.statuses.map((status) => [status, group.key] as const),
  ),
);

export function memberOrderStatusGroup(status: OrderStatus): MemberOrderStatusGroup {
  return GROUP_BY_STATUS.get(status) ?? 'processing';
}

export function resolveMemberStatusGroup(raw: string | null | undefined): MemberOrderStatusGroup | undefined {
  if (!raw) return undefined;
  const trimmed = raw.trim();
  if (GROUP_BY_KEY.has(trimmed)) return trimmed as MemberOrderStatusGroup;
  return GROUP_BY_STATUS.get(trimmed as OrderStatus);
}

const EXACT_MATCH_STATUSES = new Set<OrderStatus>([
  'PENDING_PAYMENT',
  'SHIPPING',
  'COMPLETED',
  'REFUNDED',
]);

export function memberOrderStatusDetailKey(status: OrderStatus): OrderStatus | null {
  return EXACT_MATCH_STATUSES.has(status) ? null : status;
}

export function memberOrderStatusLabelKey(status: OrderStatus): MessageKey {
  if (status === 'REFUNDED') return 'REFUNDED';
  const group = memberOrderStatusGroup(status);
  if (group === 'cancelled') return 'memberStatusCancelledShort';
  return GROUP_BY_KEY.get(group)?.labelKey ?? status;
}

export type MemberOrderRecord = Order & { items: OrderItem[] };

export async function fetchMemberOrdersByGroup(
  groupKey: MemberOrderStatusGroup | undefined,
  page: number,
  limit = 12,
): Promise<{ data: MemberOrderRecord[]; meta: Pagination }> {
  const safePage = Math.max(1, Math.floor(page) || 1);
  if (!groupKey) {
    const res = await authApi.orders({ page: safePage, limit });
    return { data: res.data, meta: res.meta ?? { page: safePage, limit, total: res.data.length } };
  }

  const group = GROUP_BY_KEY.get(groupKey);
  if (!group) {
    const res = await authApi.orders({ page: safePage, limit });
    return { data: res.data, meta: res.meta ?? { page: safePage, limit, total: res.data.length } };
  }

  if (group.statuses.length === 1) {
    const res = await authApi.orders({ page: safePage, limit, status: group.statuses[0] });
    return { data: res.data, meta: res.meta ?? { page: safePage, limit, total: res.data.length } };
  }

  const allowed = new Set<OrderStatus>(group.statuses);
  const allOrders: MemberOrderRecord[] = [];
  const batchLimit = 100;
  let batchPage = 1;
  while (true) {
    const res = await authApi.orders({ page: batchPage, limit: batchLimit });
    allOrders.push(...res.data);
    const total = res.meta?.total ?? allOrders.length;
    if (res.data.length < batchLimit || allOrders.length >= total || batchPage >= 20) break;
    batchPage += 1;
  }

  const filtered = allOrders.filter((order) => allowed.has(order.status));
  const start = (safePage - 1) * limit;
  return {
    data: filtered.slice(start, start + limit),
    meta: { page: safePage, limit, total: filtered.length },
  };
}
