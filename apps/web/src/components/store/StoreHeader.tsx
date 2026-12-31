"use client";
import Link from "next/link";
import { Suspense, useEffect, useState } from "react";
import { Menu, Search, ShoppingBag, UserRound, X } from "lucide-react";
import { ThemeToggle } from "@/components/ui/ThemeToggle";
import { LocaleSwitcher } from "@/components/ui/LocaleSwitcher";
import { Button } from "@/components/ui/Button";
import { AmbientAudioControl } from "@/components/store/AmbientAudioControl";
import { StockLabel } from "@/components/store/DeckCard";
import { ProgressiveImage } from "@/components/ui/ProgressiveImage";
import { CURATED_SEARCH_TOPICS, resolveCoverMedia, resolveProductTitle } from "@/features/catalog/luxuryHelpers";
import { formatMoney } from "@/lib/format";
import type { Product } from "@/types/catalog.types";
import { StoreNavigationBar } from "./StoreNavigationBar";
import { StoreNavigationWithParams } from "./StoreNavigationBar";
import type { StoreShellContext } from "./useStoreShell";
export function StoreHeader({
  user,
  loading,
  logout,
  t,
  locale,
  count,
  pathname,
  searchOpen,
  setSearchOpen,
  searchQuery,
  setSearchQuery,
  suggestions,
  searching,
  zeroPicks,
  setCartDrawerOpen,
  scrolled,
  cartBump,
  cartLabel,
}: Pick<
  StoreShellContext,
  | "user"
  | "loading"
  | "logout"
  | "t"
  | "locale"
  | "count"
  | "pathname"
  | "searchOpen"
  | "setSearchOpen"
  | "searchQuery"
  | "setSearchQuery"
  | "suggestions"
  | "searching"
  | "zeroPicks"
  | "setCartDrawerOpen"
  | "scrolled"
  | "cartBump"
  | "cartLabel"
>) {
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  useEffect(() => {
    setMobileMenuOpen(false);
  }, [pathname]);

  useEffect(() => {
    if (!mobileMenuOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setMobileMenuOpen(false);
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [mobileMenuOpen]);

  return (
    <>
      {mobileMenuOpen && (
        <div
          className="ww-mobile-menu-backdrop"
          aria-hidden="true"
          onClick={() => setMobileMenuOpen(false)}
        />
      )}
      <header
        className="ww-header"
        data-scrolled={scrolled ? "true" : undefined}
        data-mobile-menu={mobileMenuOpen ? "open" : "closed"}
      >
        <div className="ww-header-inner">
        <button
          type="button"
          className="ww-header-icon ww-mobile-menu-btn"
          aria-label={mobileMenuOpen ? t("close") : "Menu"}
          aria-expanded={mobileMenuOpen}
          aria-controls="store-mobile-drawer"
          onClick={() => {
            if (!mobileMenuOpen) setSearchOpen(false);
            setMobileMenuOpen((open) => !open);
          }}
        >
          {mobileMenuOpen ? <X size={20} aria-hidden="true" /> : <Menu size={20} aria-hidden="true" />}
        </button>

        <div className="ww-header-left">
          <Suspense
            fallback={
              <StoreNavigationBar
                pathname={pathname}
                activeCategorySlug={null}
                onNavigate={() => setMobileMenuOpen(false)}
              />
            }
          >
            <StoreNavigationWithParams
              pathname={pathname}
              onNavigate={() => setMobileMenuOpen(false)}
            />
          </Suspense>
        </div>

        <Link className="ww-brand" href="/" onClick={() => setMobileMenuOpen(false)}>
          <span className="ww-brand-mark" aria-hidden="true">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              className="ww-brand-deer ww-brand-deer--dark"
              src="/assets/branding/logo-deer-dark.webp"
              alt=""
            />
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              className="ww-brand-deer ww-brand-deer--light"
              src="/assets/branding/logo-deer-light.webp"
              alt=""
            />
          </span>
          <span className="ww-brand-title">WHISPERING WOODS</span>
          <span className="ww-brand-subtitle">{t("brandSubtitle")}</span>
        </Link>

        <div className="ww-utilities" id="store-mobile-drawer">
          <button
            type="button"
            className="ww-header-icon ww-header-search-btn"
            aria-label={t(searchOpen ? "close" : "search")}
            aria-expanded={searchOpen}
            aria-controls="store-search"
            onClick={() => {
              setMobileMenuOpen(false);
              setSearchOpen((open) => !open);
            }}
          >
            {searchOpen ? <X size={18} aria-hidden="true" /> : <Search size={18} aria-hidden="true" />}
          </button>
          <div className="ww-utilities-secondary">
            <LocaleSwitcher compact />
          </div>
          <Link
            href="/gio-hang"
            className="ww-header-icon ww-header-cart tabular-nums"
            aria-label={cartLabel}
            data-active={pathname === "/gio-hang" ? "true" : undefined}
            aria-current={pathname === "/gio-hang" ? "page" : undefined}
            onClick={(event) => {
              setMobileMenuOpen(false);
              if (
                pathname !== "/gio-hang" &&
                pathname !== "/thanh-toan" &&
                !event.metaKey &&
                !event.ctrlKey &&
                !event.shiftKey &&
                !event.altKey
              ) {
                event.preventDefault();
                setCartDrawerOpen(true);
              }
            }}
          >
            <ShoppingBag size={18} aria-hidden="true" />
            <span
              className="ww-cart-count"
              data-bump={cartBump ? "true" : undefined}
              aria-hidden="true"
            >
              {count ?? "—"}
            </span>
          </Link>
          <div className="ww-header-account" aria-busy={loading}>
            <details
              className="ww-account-menu"
              onBlur={(event) => {
                if (!event.currentTarget.contains(event.relatedTarget))
                  event.currentTarget.open = false;
              }}
              onClick={(event) => {
                if ((event.target as HTMLElement).closest("a,button"))
                  event.currentTarget.open = false;
              }}
              onKeyDown={(event) => {
                if (event.key === "Escape") {
                  event.currentTarget.open = false;
                  event.currentTarget.querySelector("summary")?.focus();
                }
              }}
            >
              <summary className="ww-header-icon" aria-label={t("account")}>
                <UserRound size={18} aria-hidden="true" />
              </summary>
              <div className="ww-account-menu-content">
                {loading ? (
                  <span role="status">{t("loading")}</span>
                ) : user ? (
                  <>
                    <Link href={user.role === "MEMBER" ? "/tai-khoan" : "/admin"}>
                      {t("account")}
                    </Link>
                    <button
                      type="button"
                      onClick={() => {
                        void logout();
                      }}
                    >
                      {t("logout")}
                    </button>
                  </>
                ) : (
                  <>
                    <Link href="/dang-nhap">{t("login")}</Link>
                    <Link href="/dang-ky">{t("register")}</Link>
                  </>
                )}
              </div>
            </details>
            {loading ? (
              <span className="ww-account-placeholder" aria-label={t("loading")} aria-busy="true" />
            ) : user ? (
              <>
                <Link
                  href={user.role === "MEMBER" ? "/tai-khoan" : "/admin"}
                  className="ww-header-icon ww-account-badge"
                  aria-label={t("account")}
                  title={t("account")}
                  data-active={pathname.startsWith("/tai-khoan") ? "true" : undefined}
                >
                  <span className="ww-account-badge-frame" aria-hidden="true">
                    <UserRound size={16} strokeWidth={1.75} />
                  </span>
                </Link>
                <button
                  type="button"
                  onClick={() => {
                    void logout();
                  }}
                >
                  {t("logout")}
                </button>
              </>
            ) : (
              <>
                <Link href="/dang-ky" data-active={pathname === "/dang-ky" ? "true" : undefined}>
                  {t("register")}
                </Link>
                <span aria-hidden="true">/</span>
                <Link
                  href="/dang-nhap"
                  data-active={pathname === "/dang-nhap" ? "true" : undefined}
                >
                  {t("login")}
                </Link>
              </>
            )}
          </div>
          <div className="ww-header-ambient-stack" role="group" aria-label={t("headerAmbientStack")}>
            <ThemeToggle compact className="ww-header-icon ww-header-mini-btn" />
            <AmbientAudioControl pathname={pathname} compact />
          </div>
        </div>
      </div>

      {searchOpen && (
        <div className="ww-search-wrap">
          <form
            id="store-search"
            className="ww-search"
            action="/san-pham"
            role="search"
            onSubmit={(event) => {
              const input = event.currentTarget.elements.namedItem("q") as HTMLInputElement | null;
              if (input) {
                input.value = input.value.trim();
                if (!input.value) {
                  event.preventDefault();
                  input.focus();
                }
                // Keep the native form connected until its GET navigation starts.
              }
            }}
            onKeyDown={(event) => {
              if (event.key === "Escape") {
                setSearchOpen(false);
                document
                  .querySelector<HTMLButtonElement>('[aria-controls="store-search"]')
                  ?.focus();
              }
            }}
          >
            <input
              autoFocus
              className="ww-input"
              type="search"
              name="q"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              aria-label={t("search")}
              placeholder={t("search")}
              maxLength={200}
              required
            />
            <Button type="submit" variant="secondary" aria-label={t("search")}>
              <Search size={18} aria-hidden="true" />
            </Button>
          </form>
          {searchQuery.trim().length < 2 ? (
            <div
              className="ww-search-suggest ww-search-zero"
              role="region"
              aria-label={t("searchQuickTopics")}
            >
              <div className="ww-search-zero-section">
                <p className="ww-eyebrow">{t("searchQuickTopics")}</p>
                <div className="ww-search-topics">
                  {CURATED_SEARCH_TOPICS.map((topic) => (
                    <Link
                      key={topic.href}
                      href={topic.href}
                      className="ww-search-topic-link"
                      onClick={() => setSearchOpen(false)}
                    >
                      {t(topic.key)} ↗
                    </Link>
                  ))}
                </div>
              </div>
              {zeroPicks.length > 0 && (
                <div className="ww-search-zero-section">
                  <p className="ww-eyebrow">{t("searchFeaturedPicks")}</p>
                  <ul className="ww-search-suggest-list">
                    {zeroPicks.map((product) => {
                      const variant = product.variants.reduce<
                        Product["variants"][number] | undefined
                      >(
                        (best, item) =>
                          !best || item.effectivePrice < best.effectivePrice ? item : best,
                        undefined,
                      );
                      const cover = resolveCoverMedia(product.media);
                      return (
                        <li key={product.id}>
                          <Link
                            href={`/san-pham/${product.slug}`}
                            className="ww-search-suggest-item"
                            onClick={() => setSearchOpen(false)}
                          >
                            <span className="ww-search-suggest-thumb" data-theme="dark">
                              <ProgressiveImage
                                src={cover}
                                cloudinaryWidth={120}
                                width={44}
                                height={54}
                                alt=""
                                loading="lazy"
                              />
                            </span>
                            <span className="ww-search-suggest-body">
                              <strong>{resolveProductTitle(product, locale)}</strong>
                              <span className="ww-search-suggest-meta">
                                {variant && <StockLabel mode={variant.stockMode} />}
                                <span className="ww-price tabular-nums">
                                  {variant ? formatMoney(variant.effectivePrice, locale) : "—"}
                                </span>
                              </span>
                            </span>
                          </Link>
                        </li>
                      );
                    })}
                  </ul>
                </div>
              )}
            </div>
          ) : (
            <div className="ww-search-suggest" role="region" aria-label={t("searchSuggestions")}>
              {searching ? (
                <p className="ww-muted ww-search-suggest-empty">{t("loading")}</p>
              ) : suggestions.length === 0 ? (
                <p className="ww-muted ww-search-suggest-empty">{t("searchNoMatches")}</p>
              ) : (
                <ul className="ww-search-suggest-list">
                  {suggestions.map((product) => {
                    const variant = product.variants.reduce<
                      Product["variants"][number] | undefined
                    >(
                      (best, item) =>
                        !best || item.effectivePrice < best.effectivePrice ? item : best,
                      undefined,
                    );
                    const cover = resolveCoverMedia(product.media);
                    return (
                      <li key={product.id}>
                        <Link
                          href={`/san-pham/${product.slug}`}
                          className="ww-search-suggest-item"
                          onClick={() => setSearchOpen(false)}
                        >
                          <span className="ww-search-suggest-thumb" data-theme="dark">
                            <ProgressiveImage
                              src={cover}
                              cloudinaryWidth={120}
                              width={44}
                              height={54}
                              alt=""
                              loading="lazy"
                            />
                          </span>
                          <span className="ww-search-suggest-body">
                            <strong>{resolveProductTitle(product, locale)}</strong>
                            <span className="ww-search-suggest-meta">
                              {variant && <StockLabel mode={variant.stockMode} />}
                              <span className="ww-price tabular-nums">
                                {variant ? formatMoney(variant.effectivePrice, locale) : "—"}
                              </span>
                            </span>
                          </span>
                        </Link>
                      </li>
                    );
                  })}
                </ul>
              )}
              <Link
                className="ww-search-suggest-all"
                href={`/san-pham?q=${encodeURIComponent(searchQuery.trim())}`}
                onClick={() => setSearchOpen(false)}
              >
                {t("searchViewAll")} “{searchQuery.trim()}” ↗
              </Link>
            </div>
          )}
        </div>
      )}
      </header>
    </>
  );
}
