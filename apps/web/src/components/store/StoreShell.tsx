"use client";
import Link from "next/link";
import { type ReactNode } from "react";
import { CartDrawer } from "@/components/store/CartDrawer";
import { FloatingLiveChatWidget } from "@/components/support/FloatingLiveChatWidget";
import { PendingOrderBanner } from "@/features/checkout/PendingOrders";
import { UTILITY_TICKER_KEYS } from "./StoreNavigationBar";
import { useStoreShell } from "./useStoreShell";
import { StoreHeader } from "./StoreHeader";
import { StoreFooter } from "./StoreFooter";
export function StoreShell({ children }: { children: ReactNode }) {
  const {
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
    searching,
    zeroPicks,
    cartDrawerOpen,
    setCartDrawerOpen,
    tickerPaused,
    setTickerPaused,
    scrolled,
    cartBump,
    cartLabel,
  } = useStoreShell({ children });
  return (
    <div className="ww-shell">
      <a href="#store-content" className="ww-skip">
        {t("skip")}
      </a>

      <div className="ww-topline ww-utility-bar">
        <div className="ww-utility-inner">
          <div
            className="ww-utility-marquee"
            data-paused={tickerPaused ? "true" : "false"}
            role="region"
            aria-label={t("utilityTickerLabel")}
            tabIndex={0}
            onMouseEnter={() => setTickerPaused(true)}
            onMouseLeave={() => setTickerPaused(false)}
            onFocusCapture={() => setTickerPaused(true)}
            onBlurCapture={(event) => {
              if (!event.currentTarget.contains(event.relatedTarget as Node | null))
                setTickerPaused(false);
            }}
          >
            <div className="ww-utility-track">
              <ul className="ww-utility-group">
                {UTILITY_TICKER_KEYS.map((key) => (
                  <li key={key} className="ww-utility-message">
                    <span>{t(key)}</span>
                    <span className="ww-utility-sep" aria-hidden="true">
                      ·
                    </span>
                  </li>
                ))}
              </ul>
              <ul className="ww-utility-group" aria-hidden="true">
                {UTILITY_TICKER_KEYS.map((key) => (
                  <li key={`dup-${key}`} className="ww-utility-message">
                    <span>{t(key)}</span>
                    <span className="ww-utility-sep">·</span>
                  </li>
                ))}
              </ul>
            </div>
          </div>
        </div>
      </div>

      <StoreHeader
        user={user}
        loading={loading}
        logout={logout}
        t={t}
        locale={locale}
        count={count}
        pathname={pathname}
        searchOpen={searchOpen}
        setSearchOpen={setSearchOpen}
        searchQuery={searchQuery}
        setSearchQuery={setSearchQuery}
        suggestions={suggestions}
        searching={searching}
        zeroPicks={zeroPicks}
        setCartDrawerOpen={setCartDrawerOpen}
        scrolled={scrolled}
        cartBump={cartBump}
        cartLabel={cartLabel}
      />

      {config?.isMaintenanceMode && (
        <aside role="status" className="ww-topline">
          {config.maintenanceMessage || t("maintenance")}{" "}
          <Link className="ww-button" href="/maintenance">
            {t("maintenance")}
          </Link>
        </aside>
      )}

      <PendingOrderBanner />

      <div id="store-content" className="flex-1">
        {children}
      </div>

      <StoreFooter t={t} messengerUrl={config?.messengerPageUrl} />

      {cartDrawerOpen && <CartDrawer open onClose={() => setCartDrawerOpen(false)} />}
      <FloatingLiveChatWidget messengerUrl={config?.messengerPageUrl} />
    </div>
  );
}
