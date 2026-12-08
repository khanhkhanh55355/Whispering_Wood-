"use client";
import { useState } from "react";
import { useAccount } from "@/features/account/AppProviders";
import { useResource } from "@/features/catalog/useResource";
import { staffApi } from "@/lib/api/staff.api";
import { adminApi } from "@/lib/api/admin.api";
import type { OrderStatus } from "@/types/orders.types";
export { useResource };
export { useAuthForm } from "@/features/account/useAuthForm";
export function useErpOrders(status?: OrderStatus, q?: string) {
  const { user } = useAccount();
  const [page, setPage] = useState(1);
  const resource = useResource(
    () =>
      user?.role === "ADMIN"
        ? adminApi.orders({ page, status })
        : staffApi.orders({ page, status, q }),
    `${user?.id}:${page}:${status}:${q}`,
    !!user,
  );
  return { ...resource, page, setPage };
}
