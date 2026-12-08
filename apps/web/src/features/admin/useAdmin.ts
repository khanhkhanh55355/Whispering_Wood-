"use client";
import { useAccount } from "@/features/account/AppProviders";
import { useResource } from "@/features/catalog/useResource";
export function useAdminResource<T>(
  load: () => Promise<T>,
  key: string,
  enabled = true,
) {
  const { user } = useAccount();
  return useResource(
    load,
    `${user?.id}:${key}`,
    user?.role === "ADMIN" && enabled,
  );
}
