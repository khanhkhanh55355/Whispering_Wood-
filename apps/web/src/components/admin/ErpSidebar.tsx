"use client";
import { useLocale } from "@/features/account/AppProviders";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { LogOut, Search, ShieldCheck, Store } from "lucide-react";
import { useAccount } from "@/features/account/AppProviders";
import { useResource, useAuthForm, useVisiblePolling, ErpNotificationsContext } from "@/features/staff/useErp";
import { staffApi } from "@/lib/api/staff.api";
import { adminApi } from "@/lib/api/admin.api";
import { LocaleSwitcher } from "@/components/ui/LocaleSwitcher";
import { ThemeToggle } from "@/components/ui/ThemeToggle";
import { Button } from "@/components/ui/Button";
import { getStoreOrigin, normalizeHostname } from "@/lib/adminHost";
import { ErpState, type StatusTone } from "./ErpUi";
import { CommandPalette } from "./CommandPalette";
import { TotpSecurityModal } from "./TotpSecurityModal";
import { StepUpTotpModal } from "./StepUpTotpModal";
export function ErpSidebar({ children }: { children: React.ReactNode }) {
  const { t: copy, label } = useLocale();
const navigation = [
  ["dashboard", "", copy("erp8")],
  ["orders", "/don-hang", copy("erp9")],
  ["support", "/ho-tro", copy("erp10")],
  ["products", "/san-pham", copy("erp11")],
  ["promotions", "/khuyen-mai", copy("erp12")],
  ["reconciliation", "/doi-soat", copy("erp13")],
  ["accounts", "/tai-khoan", copy("erpAccountsNav")],
  ["settings", "/cai-dat", copy("erp14")],
];
  const path = usePathname();
  const router = useRouter();
  const { user, loading, logout } = useAccount();
  const form = useAuthForm();
  const [menuOpen, setMenuOpen] = useState(false);
  const [cmdOpen, setCmdOpen] = useState(false);
  const [totpOpen, setTotpOpen] = useState(false);
  const [externalStoreHref, setExternalStoreHref] = useState<string | null>(null);
  const prevBadgeCounts = useRef<Record<string, number>>({});
  const [pingedBadges, setPingedBadges] = useState<Record<string, boolean>>({});
  useEffect(() => {
    const storeOrigin = getStoreOrigin();
    if (!storeOrigin) return;
    const storeHost = normalizeHostname(storeOrigin);
    const currentHost = normalizeHostname(window.location.hostname);
    const loopbackPair =
      (storeHost === "localhost" || storeHost === "127.0.0.1") &&
      (currentHost === "localhost" || currentHost === "127.0.0.1");
    if (storeHost && currentHost && storeHost !== currentHost && !loopbackPair) {
      setExternalStoreHref(storeOrigin);
    }
  }, []);
  useEffect(() => setMenuOpen(false), [path]);
  const login = path === "/admin/dang-nhap";
  useEffect(() => {
    if (login) return;
    const onKey = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        setCmdOpen((v) => !v);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [login]);
  const mustEnrollTotp = Boolean(!login && user && user.role !== "MEMBER" && user.totpRequired && !user.totpEnabled);
  const notifications = useResource(
    () => staffApi.dashboard(),
    `notifications:${user?.id}`,
    !login && !mustEnrollTotp && user?.role === "STAFF" && !user.mustChangePassword,
  );
  const retryNotifications = notifications.retry;
  const adminNotifications = useResource(
    () => adminApi.orders({ status: "PAID", limit: 1 }),
    `admin-notifications:${user?.id}`,
    !login && !mustEnrollTotp && user?.role === "ADMIN" && !user.mustChangePassword,
  );
  const adminDashboard = useResource(
    () => adminApi.dashboard(),
    `admin-dashboard:${user?.id}`,
    !login && !mustEnrollTotp && user?.role === "ADMIN" && !user.mustChangePassword,
  );
  const retryAdminNotifications = adminNotifications.retry;
  const retryAdminDashboard = adminDashboard.retry;
  useVisiblePolling(retryAdminNotifications, 15000, !login && !mustEnrollTotp && user?.role === "ADMIN" && !user.mustChangePassword);
  useVisiblePolling(retryAdminDashboard, 15000, !login && !mustEnrollTotp && user?.role === "ADMIN" && !user.mustChangePassword);
  useEffect(() => {
    if (!loading && !login && (!user || user.mustChangePassword))
      router.replace("/admin/dang-nhap");
  }, [loading, login, user, router]);
  useVisiblePolling(retryNotifications, 15000, !login && !mustEnrollTotp && user?.role === "STAFF" && !user.mustChangePassword);
  const navBadges: Partial<Record<string, { count: number; tone: StatusTone }>> = {};
  if (user?.role === "STAFF" && notifications.data) {
    const d = notifications.data.data;
    if (d.awaitingConfirmation > 0)
      navBadges["orders"] = { count: d.awaitingConfirmation, tone: "gold" };
    const openSupport = d.openLiveChats + d.openTickets;
    if (openSupport > 0)
      navBadges["support"] = { count: openSupport, tone: "celestial" };
  }
  if (user?.role === "ADMIN") {
    const awaiting = adminNotifications.data?.meta?.total ?? 0;
    if (awaiting > 0) navBadges["orders"] = { count: awaiting, tone: "gold" };
    const d = adminDashboard.data?.data;
    if (d) {
      const lowStockTotal =
        typeof d.lowStockCount === "number"
          ? d.lowStockCount
          : Array.isArray(d.lowStock)
            ? d.lowStock.length
            : 0;
      if (lowStockTotal > 0)
        navBadges["products"] = { count: lowStockTotal, tone: "rose" };
      if (typeof d.unmatchedPayments === "number" && d.unmatchedPayments > 0)
        navBadges["reconciliation"] = { count: d.unmatchedPayments, tone: "error" };
    }
  }
  const badgeSignature = `${navBadges["orders"]?.count ?? 0}:${navBadges["support"]?.count ?? 0}:${navBadges["products"]?.count ?? 0}:${navBadges["reconciliation"]?.count ?? 0}`;
  useEffect(() => {
    const nextCounts: Record<string, number> = {
      orders: navBadges["orders"]?.count ?? 0,
      support: navBadges["support"]?.count ?? 0,
      products: navBadges["products"]?.count ?? 0,
      reconciliation: navBadges["reconciliation"]?.count ?? 0,
    };
    const increased: Record<string, boolean> = {};
    for (const [k, count] of Object.entries(nextCounts)) {
      if (k in prevBadgeCounts.current && count > prevBadgeCounts.current[k]) {
        increased[k] = true;
      }
    }
    prevBadgeCounts.current = nextCounts;
    if (Object.keys(increased).length) {
      setPingedBadges(increased);
      const timer = window.setTimeout(() => setPingedBadges({}), 900);
      return () => window.clearTimeout(timer);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [badgeSignature]);
  if (login) return <div className="erp-login">{children}</div>;
  if (loading) return <ErpState loading />;
  if (!user || user.mustChangePassword)
    return <p role="status">{copy("erp15")}</p>;
  if (user.role === "MEMBER")
    return (
      <div className="erp-panel">
        <h1>{copy("erp16")}</h1>
        <p>{copy("erp17")}</p>
        {externalStoreHref ? (
          <a href={externalStoreHref}>{copy("erp18")}</a>
        ) : (
          <Link href="/">{copy("erp18")}</Link>
        )}
      </div>
    );
  const adminOnly = [
    "/admin/khuyen-mai",
    "/admin/doi-soat",
    "/admin/tai-khoan",
    "/admin/cai-dat",
  ].includes(path);
  return (
    <div className="erp-shell">
      <a href="#erp-main" className="ww-skip">
        {copy("erp19")}</a>
      <aside className="erp-sidebar">
        <Link href="/admin" className="erp-brand">
          {copy("erp20")}</Link>
        <p className="erp-role">
          <span className="erp-role-name">{user.fullName}</span>
          <span className="erp-role-tag">{label(user.role)}</span>
        </p>
        <Button
          className="erp-menu-toggle"
          variant="secondary"
          aria-expanded={menuOpen}
          aria-controls="erp-navigation"
          onClick={() => setMenuOpen((value) => !value)}
        >
          {copy("erp22")}</Button>
        <nav
          id="erp-navigation"
          data-open={menuOpen}
          aria-label={copy("erp23")}
        >
          {navigation.map(([navKey, suffix, title], index) => {
            if (user.role === "STAFF" && index > 3) return null;
            if (user.role === "ADMIN" && navKey === "support") return null;
            const badge = navBadges[navKey];
            return (
              <div key={navKey}>
                {(index === 0 || index === 3) && (
                  <p className="erp-group">
                    {index === 0
                      ? copy("erp24")
                      : user.role === "ADMIN"
                        ? copy("erp25")
                        : copy("erp26")}
                  </p>
                )}
                <Link
                  aria-current={path === `/admin${suffix}` ? "page" : undefined}
                  href={`/admin${suffix}`}
                >
                  <span className="erp-nav-label">{title}</span>
                  {badge && (
                    <span
                      className="erp-nav-badge"
                      data-tone={badge.tone}
                      data-ping={pingedBadges[navKey] ? "true" : undefined}
                    >
                      <span className="erp-status-dot" aria-hidden="true" />
                      {badge.count > 99 ? "99+" : badge.count}
                    </span>
                  )}
                </Link>
              </div>
            );
          })}
        </nav>
        <div className="erp-sidebar-footer">
          <Button
            variant="secondary"
            className="erp-sidebar-action"
            onClick={() => setTotpOpen(true)}
          >
            <ShieldCheck size={16} aria-hidden="true" />
            <span>{copy("erpTotpNav")}</span>
          </Button>
          {externalStoreHref ? (
            <a href={externalStoreHref} className="erp-sidebar-action">
              <Store size={16} aria-hidden="true" />
              <span>{copy("erp27")}</span>
            </a>
          ) : (
            <Link href="/" className="erp-sidebar-action">
              <Store size={16} aria-hidden="true" />
              <span>{copy("erp27")}</span>
            </Link>
          )}
          <Button
            variant="secondary"
            className="erp-sidebar-action erp-sidebar-logout"
            state={form.busy ? "loading" : "default"}
            onClick={() => {
              void form.run(async () => {
                await logout();
                router.replace("/admin/dang-nhap");
              });
            }}
          >
            <LogOut size={16} aria-hidden="true" />
            <span>{copy("erp28")}</span>
          </Button>
          <ErpState error={form.error} />
        </div>
      </aside>
      <div className="erp-column">
        <header className="erp-topbar">
          <div className="erp-topbar-utilities">
            <button
              type="button"
              className="erp-cmd-trigger"
              onClick={() => setCmdOpen(true)}
            >
              <Search size={14} aria-hidden="true" />
              <span>{copy("erpCmdOpen").replace(/\s*\(Ctrl\+K\)\s*$/i, "")}</span>
              <kbd className="erp-cmd-kbd" aria-hidden="true">Ctrl+K</kbd>
            </button>
            <LocaleSwitcher compact />
            <ThemeToggle compact className="ww-header-icon" />
          </div>
        </header>
        <CommandPalette open={cmdOpen} onClose={() => setCmdOpen(false)} />
        <TotpSecurityModal
          open={totpOpen || mustEnrollTotp}
          mandatory={mustEnrollTotp}
          onClose={() => setTotpOpen(false)}
        />
        <StepUpTotpModal />
        <main id="erp-main" className="erp-main">
          {adminOnly && user.role !== "ADMIN" ? (
            <div className="erp-panel" role="alert">
              <h1>{copy("erp35")}</h1>
              <p>{copy("erp36")}</p>
            </div>
          ) : (
            <ErpNotificationsContext.Provider value={{ staff: notifications, admin: adminNotifications, adminDashboard }}>
              {children}
            </ErpNotificationsContext.Provider>
          )}
        </main>
      </div>
    </div>
  );
}
