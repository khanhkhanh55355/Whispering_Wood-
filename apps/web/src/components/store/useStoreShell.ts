"use client";
import { usePathname } from "next/navigation";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { useAccount, useLocale } from "@/features/account/AppProviders";
import { useCartCount } from "@/features/cart/useCartCount";
import { useStoreConfig } from "@/features/catalog/useStoreConfig";
import { catalogApi } from "@/lib/api/catalog.api";
import type { Product } from "@/types/catalog.types";
export function useStoreShell({ children }: { children: ReactNode }) {
  const { user, loading, logout } = useAccount();
  const { t, locale } = useLocale();
  const count = useCartCount();
  const { config } = useStoreConfig();
  const pathname = usePathname() || "/";
  const [searchOpen, setSearchOpen] = useState(false);
  const [searchQuery, setSearchQuery] = useState("");
  const [suggestions, setSuggestions] = useState<Product[]>([]);
  const [searching, setSearching] = useState(false);
  const [zeroPicks, setZeroPicks] = useState<Product[]>([]);
  const zeroPicksLocaleRef = useRef<string | null>(null);
  const [cartDrawerOpen, setCartDrawerOpen] = useState(false);
  const [tickerPaused, setTickerPaused] = useState(false);
  const [scrolled, setScrolled] = useState(false);
  const [cartBump, setCartBump] = useState(false);
  const prevCartCount = useRef<number | null>(null);
  useEffect(() => {
    const onOpenCart = () => setCartDrawerOpen(true);
    window.addEventListener("ww:open-cart-drawer", onOpenCart);
    return () => window.removeEventListener("ww:open-cart-drawer", onOpenCart);
  }, []);
  useEffect(() => {
    setSearchOpen(false);
    setCartDrawerOpen(false);
  }, [pathname]);
  useEffect(() => {
    if (!searchOpen) return;
    if (zeroPicksLocaleRef.current === locale) return;
    let active = true;
    void catalogApi
      .products({ locale, limit: 3, sort: "bestselling" })
      .then((res) => {
        if (active) {
          zeroPicksLocaleRef.current = locale;
          setZeroPicks(res.data);
        }
      })
      .catch(() => {
        if (active) setZeroPicks([]);
      });
    return () => {
      active = false;
    };
  }, [searchOpen, locale]);
  useEffect(() => {
    if (!searchOpen) {
      setSuggestions([]);
      setSearching(false);
      return;
    }
    const trimmed = searchQuery.trim();
    if (trimmed.length < 2) {
      setSuggestions([]);
      setSearching(false);
      return;
    }
    let active = true;
    setSearching(true);
    const timer = window.setTimeout(() => {
      void catalogApi
        .products({ q: trimmed, limit: 6, locale })
        .then((res) => {
          if (active) setSuggestions(res.data);
        })
        .catch(() => {
          if (active) setSuggestions([]);
        })
        .finally(() => {
          if (active) setSearching(false);
        });
    }, 240);
    return () => {
      active = false;
      window.clearTimeout(timer);
    };
  }, [searchOpen, searchQuery, locale]);
  useEffect(() => {
    const onScroll = () => setScrolled(window.scrollY > 24);
    onScroll();
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => window.removeEventListener("scroll", onScroll);
  }, []);
  useEffect(() => {
    if (count !== null && prevCartCount.current !== null && count > prevCartCount.current) {
      setCartBump(true);
      const timer = window.setTimeout(() => setCartBump(false), 450);
      prevCartCount.current = count;
      return () => window.clearTimeout(timer);
    }
    prevCartCount.current = count;
  }, [count]);
  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    if (params.get("support") === "1") {
      window.dispatchEvent(new Event("ww:open-chat"));
      params.delete("support");
      window.history.replaceState(
        null,
        "",
        `${window.location.pathname}${params.size ? `?${params}` : ""}`,
      );
    }
  }, []);
  const cartLabel = `${t("cart")} (${count ?? "—"})`;
  return {
    children,
    user,
    loading,
    logout,
    t,
    locale,
    count,
    config,
    pathname,
    searchOpen,
    setSearchOpen,
    searchQuery,
    setSearchQuery,
    suggestions,
    setSuggestions,
    searching,
    setSearching,
    zeroPicks,
    setZeroPicks,
    zeroPicksLocaleRef,
    cartDrawerOpen,
    setCartDrawerOpen,
    tickerPaused,
    setTickerPaused,
    scrolled,
    setScrolled,
    cartBump,
    setCartBump,
    prevCartCount,
    cartLabel,
  };
}
export type StoreShellContext = ReturnType<typeof useStoreShell>;
