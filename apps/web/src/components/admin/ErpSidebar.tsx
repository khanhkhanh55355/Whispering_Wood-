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
import { ErpState, type StatusTone } from "./ErpUi";
import { CommandPalette } from "./CommandPalette";
import { TotpSecurityModal } from "./TotpSecurityModal";
export function ErpSidebar({ children }: { children: React.ReactNode }) {
  const { t: copy, label } = useLocale();
const navigation = [
  ["01", "", copy("erp8")],
  ["02", "/don-hang", copy("erp9")],
  ["03", "/ho-tro", copy("erp10")],
  ["04", "/san-pham", copy("erp11")],
  ["05", "/khuyen-mai", copy("erp12")],
  ["06", "/doi-soat", copy("erp13")],
  ["07", "/tai-khoan", copy("erpAccountsNav")],
  ["08", "/cai-dat", copy("erp14")],
];
  const path = usePathname();
  const router = useRouter();
  const { user, loading, logout } = useAccount();
  const form = useAuthForm();
  const [menuOpen, setMenuOpen] = useState(false);
  const [cmdOpen, setCmdOpen] = useState(false);
  const [totpOpen, setTotpOpen] = useState(false);
  const prevBadgeCounts = useRef<Record<string, number>>({});
  const [pingedBadges, setPingedBadges] = useState<Record<string, boolean>>({});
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
  const notifications = useResource(
    () => staffApi.dashboard(),
    `notifications:${user?.id}`,
    !login && user?.role === "STAFF" && !user.mustChangePassword,
  );
  const retryNotifications = notifications.retry;
  const adminNotifications = useResource(
    () => adminApi.orders({ status: "PAID", limit: 1 }),
    `admin-notifications:${user?.id}`,
    !login && user?.role === "ADMIN" && !user.mustChangePassword,
  );
  const adminDashboard = useResource(
    () => adminApi.dashboard(),
    `admin-dashboard:${user?.id}`,
    !login && user?.role === "ADMIN" && !user.mustChangePassword,
  );
  const retryAdminNotifications = adminNotifications.retry;
  const retryAdminDashboard = adminDashboard.retry;
  useVisiblePolling(retryAdminNotifications, 15000, !login && user?.role === "ADMIN" && !user.mustChangePassword);
  useVisiblePolling(retryAdminDashboard, 15000, !login && user?.role === "ADMIN" && !user.mustChangePassword);
  useEffect(() => {
    if (!loading && !login && (!user || user.mustChangePassword))
      router.replace("/admin/dang-nhap");
  }, [loading, login, user, router]);
  useVisiblePolling(retryNotifications, 15000, !login && user?.role === "STAFF" && !user.mustChangePassword);
  const navBadges: Partial<Record<string, { count: number; tone: StatusTone }>> = {};
  if (user?.role === "STAFF" && notifications.data) {
    const d = notifications.data.data;
    if (d.awaitingConfirmation > 0)
      navBadges["02"] = { count: d.awaitingConfirmation, tone: "gold" };
    const openSupport = d.openLiveChats + d.openTickets;
    if (openSupport > 0)
      navBadges["03"] = { count: openSupport, tone: "celestial" };
  }
  if (user?.role === "ADMIN") {
    const awaiting = adminNotifications.data?.meta?.total ?? 0;
    if (awaiting > 0) navBadges["02"] = { count: awaiting, tone: "gold" };
    const d = adminDashboard.data?.data;
    if (d) {
      const lowStockTotal =
        typeof d.lowStockCount === "number"
          ? d.lowStockCount
          : Array.isArray(d.lowStock)
            ? d.lowStock.length
            : 0;
      if (lowStockTotal > 0)
        navBadges["04"] = { count: lowStockTotal, tone: "rose" };
      if (typeof d.unmatchedPayments === "number" && d.unmatchedPayments > 0)
        navBadges["06"] = { count: d.unmatchedPayments, tone: "error" };
    }
  }
  const badgeSignature = `${navBadges["02"]?.count ?? 0}:${navBadges["03"]?.count ?? 0}:${navBadges["04"]?.count ?? 0}:${navBadges["06"]?.count ?? 0}`;
  useEffect(() => {
    const nextCounts: Record<string, number> = {
      "02": navBadges["02"]?.count ?? 0,
      "03": navBadges["03"]?.count ?? 0,
      "04": navBadges["04"]?.count ?? 0,
      "06": navBadges["06"]?.count ?? 0,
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
        <Link href="/">{copy("erp18")}</Link>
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
          {label(user.role)} · {user.fullName}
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
          {navigation.map(([number, suffix, title], index) => {
            if (user.role === "STAFF" && index > 3) return null;
            const badge = navBadges[number];
            return (
              <div key={number}>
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
                  <span className="erp-nav-num">{number}</span>
                  <span className="erp-nav-label">{title}</span>
                  {badge && (
                    <span
                      className="erp-nav-badge"
                      data-tone={badge.tone}
                      data-ping={pingedBadges[number] ? "true" : undefined}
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
          <Link href="/" className="erp-sidebar-action">
            <Store size={16} aria-hidden="true" />
            <span>{copy("erp27")}</span>
          </Link>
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
              <span>{copy("erpCmdOpen")}</span>
            </button>
            <LocaleSwitcher compact />
            <ThemeToggle compact className="ww-header-icon" />
          </div>
        </header>
        <CommandPalette open={cmdOpen} onClose={() => setCmdOpen(false)} />
        <TotpSecurityModal open={totpOpen} onClose={() => setTotpOpen(false)} />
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
