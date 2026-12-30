"use client";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { ChevronDown, Mail, Phone } from "lucide-react";
import { useLocale } from "@/features/account/AppProviders";
import { CATEGORY_NAV_ITEMS, resolveCategoryItem } from "@/features/catalog/categoryNav";
import { useStoreConfig } from "@/features/catalog/useStoreConfig";
import { getDictionary, type MessageKey } from "@/lib/i18n";

export const UTILITY_TICKER_KEYS: readonly MessageKey[] = [
  "utilityTicker1",
  "utilityTicker2",
  "utilityTicker3",
  "utilityTicker4",
];

export const SHOP_PHONE_DISPLAY = "091 704 05 48";

export const SHOP_EMAIL = "whisperingwoods291225@gmail.com";

export const SHOP_FANPAGE_URL = "https://www.facebook.com/profile.php?id=61585799369758";

export type OpenMenu = "products" | "contact" | null;

export function StoreNavigationBar({
  pathname,
  activeCategorySlug,
  onNavigate,
}: {
  pathname: string;
  activeCategorySlug: string | null;
  onNavigate?: () => void;
}) {
  const { t, locale } = useLocale();
  const { config } = useStoreConfig();
  const [openMenu, setOpenMenu] = useState<OpenMenu>(null);
  const navRef = useRef<HTMLDivElement>(null);
  const productsBtnRef = useRef<HTMLButtonElement>(null);
  const contactBtnRef = useRef<HTMLButtonElement>(null);
  const nav = getDictionary(locale).nav;

  const isHome = pathname === "/";
  const isCatalog = pathname === "/san-pham";
  const isProductDetail = pathname.startsWith("/san-pham/");
  const isCombo = pathname === "/combo" || pathname.startsWith("/combo/");
  const isProductsSection = isCatalog || isProductDetail || isCombo;
  const isLookup = pathname === "/tra-cuu-don";

  useEffect(() => {
    setOpenMenu(null);
  }, [pathname, activeCategorySlug]);

  useEffect(() => {
    if (!openMenu) return;
    const onPointerDown = (event: PointerEvent) => {
      if (!navRef.current?.contains(event.target as Node)) {
        setOpenMenu(null);
      }
    };
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        const trigger = openMenu === "products" ? productsBtnRef.current : contactBtnRef.current;
        setOpenMenu(null);
        trigger?.focus();
      }
    };
    document.addEventListener("pointerdown", onPointerDown);
    document.addEventListener("keydown", onKeyDown);
    return () => {
      document.removeEventListener("pointerdown", onPointerDown);
      document.removeEventListener("keydown", onKeyDown);
    };
  }, [openMenu]);

  return (
    <div className="ww-navigation" ref={navRef}>
      <nav className="ww-nav" aria-label={t("categoryExplore")}>
        <Link
          href="/"
          className="ww-nav-link"
          data-active={isHome ? "true" : undefined}
          aria-current={isHome ? "page" : undefined}
          onClick={() => {
            setOpenMenu(null);
            onNavigate?.();
          }}
        >
          {t("home")}
        </Link>

        <div className="ww-nav-item">
          <button
            ref={productsBtnRef}
            type="button"
            className="ww-nav-trigger"
            data-active={isProductsSection ? "true" : undefined}
            aria-expanded={openMenu === "products"}
            aria-haspopup="true"
            aria-controls="nav-products-menu"
            onClick={() => setOpenMenu((current) => (current === "products" ? null : "products"))}
          >
            <span>{t("productsNav")}</span>
            <ChevronDown className="ww-nav-chevron" size={14} aria-hidden="true" />
          </button>
          {openMenu === "products" && (
            <div
              id="nav-products-menu"
              className="ww-nav-dropdown"
              role="region"
              aria-label={t("productsNav")}
            >
              <Link
                href="/san-pham"
                className="ww-nav-dropdown-item"
                data-active={isCatalog && !activeCategorySlug ? "true" : undefined}
                aria-current={isCatalog && !activeCategorySlug ? "page" : undefined}
                onClick={() => {
                  setOpenMenu(null);
                  onNavigate?.();
                }}
              >
                {t("allProducts")}
              </Link>
              {CATEGORY_NAV_ITEMS.filter((item) => item.code !== "OTHER").map((item) => {
                const active = isCatalog && activeCategorySlug === item.slug;
                return (
                  <Link
                    key={item.slug}
                    href={`/san-pham?category=${item.slug}`}
                    className="ww-nav-dropdown-item"
                    data-active={active ? "true" : undefined}
                    aria-current={active ? "page" : undefined}
                    onClick={() => {
                      setOpenMenu(null);
                      onNavigate?.();
                    }}
                  >
                    {nav[item.navKey]}
                  </Link>
                );
              })}
              <Link
                href="/combo"
                className="ww-nav-dropdown-item"
                data-active={isCombo ? "true" : undefined}
                aria-current={isCombo ? "page" : undefined}
                onClick={() => {
                  setOpenMenu(null);
                  onNavigate?.();
                }}
              >
                {t("erp111")}
              </Link>
              {CATEGORY_NAV_ITEMS.filter((item) => item.code === "OTHER").map((item) => {
                const active = isCatalog && activeCategorySlug === item.slug;
                return (
                  <Link
                    key={item.slug}
                    href={`/san-pham?category=${item.slug}`}
                    className="ww-nav-dropdown-item"
                    data-active={active ? "true" : undefined}
                    aria-current={active ? "page" : undefined}
                    onClick={() => {
                      setOpenMenu(null);
                      onNavigate?.();
                    }}
                  >
                    {nav[item.navKey]}
                  </Link>
                );
              })}
            </div>
          )}
        </div>

        <div className="ww-nav-item">
          <button
            ref={contactBtnRef}
            type="button"
            className="ww-nav-trigger"
            aria-expanded={openMenu === "contact"}
            aria-haspopup="true"
            aria-controls="nav-contact-menu"
            onClick={() => setOpenMenu((current) => (current === "contact" ? null : "contact"))}
          >
            <span>{t("contactNav")}</span>
            <ChevronDown className="ww-nav-chevron" size={14} aria-hidden="true" />
          </button>
          {openMenu === "contact" && (
            <div
              id="nav-contact-menu"
              className="ww-nav-dropdown ww-nav-dropdown--contact"
              role="region"
              aria-label={t("contactNav")}
            >
              <div className="ww-nav-contact-row tabular-nums">
                <Phone size={15} aria-hidden="true" />
                <span>{SHOP_PHONE_DISPLAY}</span>
              </div>
              <div className="ww-nav-contact-row">
                <Mail size={15} aria-hidden="true" />
                <span>{SHOP_EMAIL}</span>
              </div>
              <Link
                href="/chung-nhan"
                className="ww-nav-dropdown-item"
                data-active={pathname === "/chung-nhan" ? "true" : undefined}
                aria-current={pathname === "/chung-nhan" ? "page" : undefined}
                onClick={() => {
                  setOpenMenu(null);
                  onNavigate?.();
                }}
              >
                {t("certificatesNav")}
              </Link>
              <a
                className="ww-button ww-nav-contact-cta"
                href={config?.messengerPageUrl || SHOP_FANPAGE_URL}
                target="_blank"
                rel="noopener noreferrer"
                onClick={() => {
                  setOpenMenu(null);
                  onNavigate?.();
                }}
              >
                {t("contactFanpage")} ↗
              </a>
            </div>
          )}
        </div>

        <Link
          href="/tra-cuu-don"
          className="ww-nav-link"
          data-active={isLookup ? "true" : undefined}
          aria-current={isLookup ? "page" : undefined}
          onClick={() => {
            setOpenMenu(null);
            onNavigate?.();
          }}
        >
          {t("lookup")}
        </Link>
      </nav>
    </div>
  );
}

export function StoreNavigationWithParams({
  pathname,
  onNavigate,
}: {
  pathname: string;
  onNavigate?: () => void;
}) {
  const searchParams = useSearchParams();
  const activeCategorySlug = resolveCategoryItem(searchParams.get("category"))?.slug ?? null;
  return (
    <StoreNavigationBar
      pathname={pathname}
      activeCategorySlug={activeCategorySlug}
      onNavigate={onNavigate}
    />
  );
}
