"use client";
import { useEffect, useState } from "react";
import { useAccount } from "@/features/account/AppProviders";
import { useResource, type ResourceOptions } from "@/features/catalog/useResource";
import { toSku, toSlug } from "@/lib/validation";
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

export function useAutoSlug(initialSlug = "", resetKey = "new") {
  const [slug, setSlug] = useState(initialSlug);
  const [manual, setManual] = useState(Boolean(initialSlug));

  useEffect(() => {
    setSlug(initialSlug);
    setManual(Boolean(initialSlug));
  }, [initialSlug, resetKey]);

  const onSlugChange = (value: string) => {
    setSlug(value);
    setManual(value.trim().length > 0);
  };

  const syncFromSource = (primary: string, fallback = "") => {
    if (manual) return;
    setSlug(toSlug(primary) || toSlug(fallback));
  };

  return { slug, onSlugChange, syncFromSource };
}

export function useAutoSku(
  initialSku = "",
  resetKey = "new",
  productBase = "",
  existingSkus: string[] = [],
) {
  const [sku, setSku] = useState(initialSku);
  const [manual, setManual] = useState(Boolean(initialSku));

  useEffect(() => {
    setSku(initialSku);
    setManual(Boolean(initialSku));
  }, [initialSku, resetKey]);

  const onSkuChange = (value: string) => {
    setSku(value);
    setManual(value.trim().length > 0);
  };

  const syncFromSource = (primary: string, fallback = "") => {
    if (manual) return;
    setSku(toSku(productBase, primary, fallback, existingSkus));
  };

  return { sku, onSkuChange, syncFromSource };
}
