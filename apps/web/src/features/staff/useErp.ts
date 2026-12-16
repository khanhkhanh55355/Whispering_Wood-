"use client";
import { createContext, useEffect, useState } from "react";
import { useAccount } from "@/features/account/AppProviders";
import { useResource } from "@/features/catalog/useResource";
import { staffApi } from "@/lib/api/staff.api";
import { adminApi } from "@/lib/api/admin.api";
import type { OrderStatus } from "@/types/orders.types";
export { useResource };
export { useAuthForm } from "@/features/account/useAuthForm";
export function useErpOrders(
  status?: OrderStatus,
  q?: string,
  extra?: { overdueEta?: boolean; from?: string; to?: string },
) {
  const { user } = useAccount();
  const [page, setPage] = useState(1);
  const overdueEta = extra?.overdueEta || undefined;
  const from = extra?.from || undefined;
  const to = extra?.to || undefined;
  const resource = useResource(
    () =>
      user?.role === "ADMIN"
        ? adminApi.orders({ page, status, q: q || undefined, overdueEta, from, to })
        : staffApi.orders({ page, status, q: q || undefined, overdueEta, from, to }),
    `${user?.id}:${page}:${status}:${q ?? ""}:${overdueEta ?? ""}:${from ?? ""}:${to ?? ""}`,
    !!user,
    { keepPreviousData: true },
  );
  return { ...resource, page, setPage };
}

export const ErpNotificationsContext = createContext<{
  staff: ReturnType<typeof useResource<Awaited<ReturnType<typeof staffApi.dashboard>>>>;
  admin: ReturnType<typeof useResource<Awaited<ReturnType<typeof adminApi.orders>>>>;
  adminDashboard: ReturnType<typeof useResource<Awaited<ReturnType<typeof adminApi.dashboard>>>>;
} | null>(null);

export function useVisiblePolling(retry: () => void, delay: number, enabled = true) {
  useEffect(() => {
    if (!enabled) return;
    let timer: ReturnType<typeof setInterval> | undefined;
    const sync = () => {
      clearInterval(timer);
      if (document.visibilityState === "visible") {
        retry();
        timer = setInterval(retry, delay);
      }
    };
    if (document.visibilityState === "visible") timer = setInterval(retry, delay);
    document.addEventListener("visibilitychange", sync);
    return () => {
      clearInterval(timer);
      document.removeEventListener("visibilitychange", sync);
    };
  }, [retry, delay, enabled]);
}
