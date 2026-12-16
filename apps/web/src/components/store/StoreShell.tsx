'use client';
import Link from 'next/link';
import { usePathname, useSearchParams } from 'next/navigation';
import { Suspense, useEffect, useRef, useState, type ReactNode } from 'react';
import { ChevronDown, Mail, Phone, Search, ShoppingBag, UserRound, X } from 'lucide-react';
import { useAccount, useLocale } from '@/features/account/AppProviders';
import { useCartCount } from '@/features/cart/useCartCount';
import { useStoreConfig } from '@/features/catalog/useStoreConfig';
import { CATEGORY_NAV_ITEMS, resolveCategoryItem } from '@/features/catalog/categoryNav';
import { getDictionary, type MessageKey } from '@/lib/i18n';
import { ThemeToggle } from '@/components/ui/ThemeToggle';
import { LocaleSwitcher } from '@/components/ui/LocaleSwitcher';
import { Button } from '@/components/ui/Button';
import { AmbientAudioControl } from '@/components/store/AmbientAudioControl';
import { CartDrawer } from '@/components/store/CartDrawer';
import { StockLabel } from '@/components/store/DeckCard';
import { ProgressiveImage } from '@/components/ui/ProgressiveImage';
import { FloatingLiveChatWidget } from '@/components/support/FloatingLiveChatWidget';
import { catalogApi } from '@/lib/api/catalog.api';
import { CURATED_SEARCH_TOPICS, resolveCoverMedia } from '@/features/catalog/luxuryHelpers';
import { formatMoney } from '@/lib/format';
import type { Product } from '@/types/catalog.types';

const UTILITY_TICKER_KEYS: readonly MessageKey[] = [
  'utilityTicker1',
  'utilityTicker2',
  'utilityTicker3',
  'utilityTicker4',
];
const SHOP_PHONE_DISPLAY = '091 704 05 48';
const SHOP_EMAIL = 'whisperingwoods291225@gmail.com';
const SHOP_FANPAGE_URL = 'https://www.facebook.com/profile.php?id=61585799369758';

type OpenMenu = 'products' | 'contact' | null;

function StoreNavigationBar({
  pathname,
  activeCategorySlug,
  searchOpen,
  onToggleSearch,
}: {
  pathname: string;
  activeCategorySlug: string | null;
  searchOpen: boolean;
  onToggleSearch: () => void;
}) {
  const { t, locale } = useLocale();
  const [openMenu, setOpenMenu] = useState<OpenMenu>(null);
  const navRef = useRef<HTMLDivElement>(null);
  const productsBtnRef = useRef<HTMLButtonElement>(null);
  const contactBtnRef = useRef<HTMLButtonElement>(null);
  const nav = getDictionary(locale).nav;

  const isHome = pathname === '/';
  const isCatalog = pathname === '/san-pham';
  const isProductDetail = pathname.startsWith('/san-pham/');
  const isCombo = pathname === '/combo' || pathname.startsWith('/combo/');
  const isProductsSection = isCatalog || isProductDetail || isCombo;
  const isLookup = pathname === '/tra-cuu-don';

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
      if (event.key === 'Escape') {
        const trigger = openMenu === 'products' ? productsBtnRef.current : contactBtnRef.current;
        setOpenMenu(null);
        trigger?.focus();
      }
    };
    document.addEventListener('pointerdown', onPointerDown);
    document.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('pointerdown', onPointerDown);
      document.removeEventListener('keydown', onKeyDown);
    };
  }, [openMenu]);

  return (
    <div className="ww-navigation" ref={navRef}>
      <nav className="ww-nav" aria-label={t('categoryExplore')}>
        <Link
          href="/"
          className="ww-nav-link"
          data-active={isHome ? 'true' : undefined}
          aria-current={isHome ? 'page' : undefined}
          onClick={() => setOpenMenu(null)}
        >
          {t('home')}
        </Link>

        <div className="ww-nav-item">
          <button
            ref={productsBtnRef}
            type="button"
            className="ww-nav-trigger"
            data-active={isProductsSection ? 'true' : undefined}
            aria-expanded={openMenu === 'products'}
            aria-haspopup="true"
            aria-controls="nav-products-menu"
            onClick={() => setOpenMenu(current => (current === 'products' ? null : 'products'))}
          >
            <span>{t('productsNav')}</span>
            <ChevronDown className="ww-nav-chevron" size={14} aria-hidden="true" />
          </button>
          {openMenu === 'products' && (
            <div id="nav-products-menu" className="ww-nav-dropdown" role="region" aria-label={t('productsNav')}>
              <Link
                href="/san-pham"
                className="ww-nav-dropdown-item"
                data-active={isCatalog && !activeCategorySlug ? 'true' : undefined}
                aria-current={isCatalog && !activeCategorySlug ? 'page' : undefined}
                onClick={() => setOpenMenu(null)}
              >
                {t('allProducts')}
              </Link>
              {CATEGORY_NAV_ITEMS.filter(item => item.code !== 'OTHER').map(item => {
                const active = isCatalog && activeCategorySlug === item.slug;
                return (
                  <Link
                    key={item.slug}
                    href={`/san-pham?category=${item.slug}`}
                    className="ww-nav-dropdown-item"
                    data-active={active ? 'true' : undefined}
                    aria-current={active ? 'page' : undefined}
                    onClick={() => setOpenMenu(null)}
                  >
                    {nav[item.navKey]}
                  </Link>
                );
              })}
              <Link
                href="/combo"
                className="ww-nav-dropdown-item"
                data-active={isCombo ? 'true' : undefined}
                aria-current={isCombo ? 'page' : undefined}
                onClick={() => setOpenMenu(null)}
              >
                {t('erp111')}
              </Link>
              {CATEGORY_NAV_ITEMS.filter(item => item.code === 'OTHER').map(item => {
                const active = isCatalog && activeCategorySlug === item.slug;
                return (
                  <Link
                    key={item.slug}
                    href={`/san-pham?category=${item.slug}`}
                    className="ww-nav-dropdown-item"
                    data-active={active ? 'true' : undefined}
                    aria-current={active ? 'page' : undefined}
                    onClick={() => setOpenMenu(null)}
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
            aria-expanded={openMenu === 'contact'}
            aria-haspopup="true"
            aria-controls="nav-contact-menu"
            onClick={() => setOpenMenu(current => (current === 'contact' ? null : 'contact'))}
          >
            <span>{t('contactNav')}</span>
            <ChevronDown className="ww-nav-chevron" size={14} aria-hidden="true" />
          </button>
          {openMenu === 'contact' && (
            <div
              id="nav-contact-menu"
              className="ww-nav-dropdown ww-nav-dropdown--contact"
              role="region"
              aria-label={t('contactNav')}
            >
              <div className="ww-nav-contact-row tabular-nums">
                <Phone size={15} aria-hidden="true" />
                <span>{SHOP_PHONE_DISPLAY}</span>
              </div>
              <div className="ww-nav-contact-row">
                <Mail size={15} aria-hidden="true" />
                <span>{SHOP_EMAIL}</span>
              </div>
              <a
                className="ww-button ww-nav-contact-cta"
                href={SHOP_FANPAGE_URL}
                target="_blank"
                rel="noopener noreferrer"
                onClick={() => setOpenMenu(null)}
              >
                {t('contactFanpage')} ↗
              </a>
            </div>
          )}
        </div>

        <Link
          href="/tra-cuu-don"
          className="ww-nav-link"
          data-active={isLookup ? 'true' : undefined}
          aria-current={isLookup ? 'page' : undefined}
          onClick={() => setOpenMenu(null)}
        >
          {t('lookup')}
        </Link>
      </nav>

      <button
        type="button"
        className="ww-header-icon"
        aria-label={t(searchOpen ? 'close' : 'search')}
        aria-expanded={searchOpen}
        aria-controls="store-search"
        onClick={() => {
          setOpenMenu(null);
          onToggleSearch();
        }}
      >
        {searchOpen ? <X size={18} aria-hidden="true" /> : <Search size={18} aria-hidden="true" />}
      </button>
    </div>
  );
}

function StoreNavigationWithParams({
  pathname,
  searchOpen,
  onToggleSearch,
}: {
  pathname: string;
  searchOpen: boolean;
  onToggleSearch: () => void;
}) {
  const searchParams = useSearchParams();
  const activeCategorySlug = resolveCategoryItem(searchParams.get('category'))?.slug ?? null;
  return (
    <StoreNavigationBar
      pathname={pathname}
      activeCategorySlug={activeCategorySlug}
      searchOpen={searchOpen}
      onToggleSearch={onToggleSearch}
    />
  );
}

export function StoreShell({ children }: { children: ReactNode }) {
  const { user, loading, logout } = useAccount();
  const { t, locale } = useLocale();
  const count = useCartCount();
  const { config } = useStoreConfig();
  const pathname = usePathname() || '/';
  const [searchOpen, setSearchOpen] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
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
    window.addEventListener('ww:open-cart-drawer', onOpenCart);
    return () => window.removeEventListener('ww:open-cart-drawer', onOpenCart);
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
      .products({ locale, limit: 3, sort: 'bestselling' })
      .then(res => {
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
        .then(res => {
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
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => window.removeEventListener('scroll', onScroll);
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
    if (params.get('support') === '1') {
      window.dispatchEvent(new Event('ww:open-chat'));
      params.delete('support');
      window.history.replaceState(null, '', `${window.location.pathname}${params.size ? `?${params}` : ''}`);
    }
  }, []);

  const cartLabel = `${t('cart')} (${count ?? '—'})`;

  return (
    <div className="ww-shell">
      <a href="#store-content" className="ww-skip">
        {t('skip')}
      </a>

      <div className="ww-topline ww-utility-bar">
        <div className="ww-utility-inner">
          <div
            className="ww-utility-marquee"
            data-paused={tickerPaused ? 'true' : 'false'}
            role="region"
            aria-label={t('utilityTickerLabel')}
            tabIndex={0}
            onMouseEnter={() => setTickerPaused(true)}
            onMouseLeave={() => setTickerPaused(false)}
            onFocusCapture={() => setTickerPaused(true)}
            onBlurCapture={event => {
              if (!event.currentTarget.contains(event.relatedTarget as Node | null)) setTickerPaused(false);
            }}
          >
            <div className="ww-utility-track">
              <ul className="ww-utility-group">
                {UTILITY_TICKER_KEYS.map(key => (
                  <li key={key} className="ww-utility-message">
                    <span>{t(key)}</span>
                    <span className="ww-utility-sep" aria-hidden="true">·</span>
                  </li>
                ))}
              </ul>
              <ul className="ww-utility-group" aria-hidden="true">
                {UTILITY_TICKER_KEYS.map(key => (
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

      <header className="ww-header" data-scrolled={scrolled ? 'true' : undefined}>
        <div className="ww-header-inner">
          <Suspense
            fallback={
              <StoreNavigationBar
                pathname={pathname}
                activeCategorySlug={null}
                searchOpen={searchOpen}
                onToggleSearch={() => setSearchOpen(open => !open)}
              />
            }
          >
            <StoreNavigationWithParams
              pathname={pathname}
              searchOpen={searchOpen}
              onToggleSearch={() => setSearchOpen(open => !open)}
            />
          </Suspense>

          <Link className="ww-brand" href="/">
            <span className="ww-brand-mark" aria-hidden="true">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img className="ww-brand-deer ww-brand-deer--dark" src="/assets/branding/logo-deer-dark.webp" alt="" />
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img className="ww-brand-deer ww-brand-deer--light" src="/assets/branding/logo-deer-light.webp" alt="" />
            </span>
            <span className="ww-brand-title">WHISPERING WOODS</span>
            <span className="ww-brand-subtitle">{t('brandSubtitle')}</span>
          </Link>

          <div className="ww-utilities">
            <LocaleSwitcher compact />
            <ThemeToggle compact className="ww-header-icon" />
            <AmbientAudioControl pathname={pathname} />
            <Link
              href="/gio-hang"
              className="ww-header-icon ww-header-cart tabular-nums"
              aria-label={cartLabel}
              data-active={pathname === '/gio-hang' ? 'true' : undefined}
              aria-current={pathname === '/gio-hang' ? 'page' : undefined}
              onClick={event => {
                if (pathname !== '/gio-hang' && pathname !== '/thanh-toan' && !event.metaKey && !event.ctrlKey && !event.shiftKey && !event.altKey) {
                  event.preventDefault();
                  setCartDrawerOpen(true);
                }
              }}
            >
              <ShoppingBag size={18} aria-hidden="true" />
              <span className="ww-cart-count" data-bump={cartBump ? 'true' : undefined} aria-hidden="true">
                {count ?? '—'}
              </span>
            </Link>
            <div className="ww-header-account" aria-busy={loading}>
              <details className="ww-account-menu" onBlur={event => {
                if (!event.currentTarget.contains(event.relatedTarget)) event.currentTarget.open = false;
              }} onClick={event => {
                if ((event.target as HTMLElement).closest('a,button')) event.currentTarget.open = false;
              }} onKeyDown={event => {
                if (event.key === 'Escape') {
                  event.currentTarget.open = false;
                  event.currentTarget.querySelector('summary')?.focus();
                }
              }}>
                <summary className="ww-header-icon" aria-label={t('account')}><UserRound size={18} aria-hidden="true" /></summary>
                <div className="ww-account-menu-content">
                  {loading ? <span role="status">{t('loading')}</span> : user ? <>
                    <Link href={user.role === 'MEMBER' ? '/tai-khoan' : '/admin'}>{t('account')}</Link>
                    <button type="button" onClick={() => { void logout(); }}>{t('logout')}</button>
                  </> : <><Link href="/dang-nhap">{t('login')}</Link><Link href="/dang-ky">{t('register')}</Link></>}
                </div>
              </details>
              {loading ? (
                <span className="ww-account-placeholder" aria-label={t('loading')} aria-busy="true" />
              ) : user ? (
                <>
                  <Link
                    href={user.role === 'MEMBER' ? '/tai-khoan' : '/admin'}
                    data-active={pathname.startsWith('/tai-khoan') ? 'true' : undefined}
                  >
                    {t('account')}
                  </Link>
                  <button
                    type="button"
                    onClick={() => {
                      void logout();
                    }}
                  >
                    {t('logout')}
                  </button>
                </>
              ) : (
                <>
                  <Link href="/dang-ky" data-active={pathname === '/dang-ky' ? 'true' : undefined}>
                    {t('register')}
                  </Link>
                  <span aria-hidden="true">/</span>
                  <Link href="/dang-nhap" data-active={pathname === '/dang-nhap' ? 'true' : undefined}>
                    {t('login')}
                  </Link>
                </>
              )}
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
              onSubmit={event => {
                const input = event.currentTarget.elements.namedItem('q') as HTMLInputElement | null;
                if (input) {
                  input.value = input.value.trim();
                  if (!input.value) {
                    event.preventDefault();
                    input.focus();
                  }
                  // Keep the native form connected until its GET navigation starts.
                }
              }}
              onKeyDown={event => {
                if (event.key === 'Escape') {
                  setSearchOpen(false);
                  document.querySelector<HTMLButtonElement>('[aria-controls="store-search"]')?.focus();
                }
              }}
            >
              <input
                autoFocus
                className="ww-input"
                type="search"
                name="q"
                value={searchQuery}
                onChange={e => setSearchQuery(e.target.value)}
                aria-label={t('search')}
                placeholder={t('search')}
                maxLength={200}
                required
              />
              <Button type="submit" variant="secondary" aria-label={t('search')}>
                <Search size={18} aria-hidden="true" />
              </Button>
            </form>
            {searchQuery.trim().length < 2 ? (
              <div className="ww-search-suggest ww-search-zero" role="region" aria-label={t('searchQuickTopics')}>
                <div className="ww-search-zero-section">
                  <p className="ww-eyebrow">{t('searchQuickTopics')}</p>
                  <div className="ww-search-topics">
                    {CURATED_SEARCH_TOPICS.map(topic => (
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
                    <p className="ww-eyebrow">{t('searchFeaturedPicks')}</p>
                    <ul className="ww-search-suggest-list">
                      {zeroPicks.map(product => {
                        const variant = product.variants.reduce<Product['variants'][number] | undefined>(
                          (best, item) => (!best || item.effectivePrice < best.effectivePrice ? item : best),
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
                                <ProgressiveImage src={cover} cloudinaryWidth={120} width={44} height={54} alt="" loading="lazy" />
                              </span>
                              <span className="ww-search-suggest-body">
                                <strong>{product.title}</strong>
                                <span className="ww-search-suggest-meta">
                                  {variant && <StockLabel mode={variant.stockMode} />}
                                  <span className="ww-price tabular-nums">
                                    {variant ? formatMoney(variant.effectivePrice, locale) : '—'}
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
              <div className="ww-search-suggest" role="region" aria-label={t('searchSuggestions')}>
                {searching ? (
                  <p className="ww-muted ww-search-suggest-empty">{t('loading')}</p>
                ) : suggestions.length === 0 ? (
                  <p className="ww-muted ww-search-suggest-empty">{t('searchNoMatches')}</p>
                ) : (
                  <ul className="ww-search-suggest-list">
                    {suggestions.map(product => {
                      const variant = product.variants.reduce<Product['variants'][number] | undefined>(
                        (best, item) => (!best || item.effectivePrice < best.effectivePrice ? item : best),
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
                              <ProgressiveImage src={cover} cloudinaryWidth={120} width={44} height={54} alt="" loading="lazy" />
                            </span>
                            <span className="ww-search-suggest-body">
                              <strong>{product.title}</strong>
                              <span className="ww-search-suggest-meta">
                                {variant && <StockLabel mode={variant.stockMode} />}
                                <span className="ww-price tabular-nums">
                                  {variant ? formatMoney(variant.effectivePrice, locale) : '—'}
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
                  {t('searchViewAll')} “{searchQuery.trim()}” ↗
                </Link>
              </div>
            )}
          </div>
        )}
      </header>

      {config?.isMaintenanceMode && (
        <aside role="status" className="ww-topline">
          {config.maintenanceMessage || t('maintenance')}{' '}
          <Link className="ww-button" href="/maintenance">
            {t('maintenance')}
          </Link>
        </aside>
      )}

      <div id="store-content" className="flex-1">
        {children}
      </div>

      <footer className="ww-footer">
        <div className="ww-footer-minimal">
          <div className="ww-footer-lockup">
            <div className="ww-footer-antlers" aria-hidden="true">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                className="ww-footer-antlers-img ww-footer-antlers-img--dark"
                src="/assets/branding/footer-antlers-dark.webp"
                alt=""
                width={920}
                height={372}
              />
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                className="ww-footer-antlers-img ww-footer-antlers-img--light"
                src="/assets/branding/footer-antlers-light.webp"
                alt=""
                width={920}
                height={372}
              />
            </div>
            <div className="ww-footer-wordmark">WHISPERING WOODS</div>
          </div>
          <nav className="ww-footer-policies" aria-label={t('policies')}>
            <Link href="/chinh-sach/purchase-policy">{t('footerPurchasePolicy')}</Link>
            <span className="ww-footer-sep" aria-hidden="true">
              ·
            </span>
            <Link href="/chinh-sach/return-policy">{t('footerReturnPolicy48')}</Link>
            <span className="ww-footer-sep" aria-hidden="true">
              ·
            </span>
            <Link href="/chinh-sach/privacy-policy">{t('footerPrivacyPolicy')}</Link>
          </nav>
          <p className="ww-footer-meta">
            © 2026 WHISPERING WOODS · {t('disclaimer')}
          </p>
        </div>
      </footer>

      {cartDrawerOpen && <CartDrawer open onClose={() => setCartDrawerOpen(false)} />}
      <FloatingLiveChatWidget messengerUrl={config?.messengerPageUrl} />
    </div>
  );
}
