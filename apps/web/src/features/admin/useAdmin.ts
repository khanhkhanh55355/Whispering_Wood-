"use client";
import { useAccount } from "@/features/account/AppProviders";
import { useResource, type ResourceOptions } from "@/features/catalog/useResource";
export function useAdminResource<T>(
  load: () => Promise<T>,
  key: string,
  enabled = true,
  options?: ResourceOptions<T>,
) {
  const { user } = useAccount();
  return useResource(
    load,
    `${user?.id}:${key}`,
    user?.role === "ADMIN" && enabled,
    options,
  );
}
