"use client";
import { useLocale } from "@/features/account/AppProviders";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { useAccount } from "@/features/account/AppProviders";
import { useResource, useAuthForm } from "@/features/staff/useErp";
import { staffApi } from "@/lib/api/staff.api";
import { adminApi } from "@/lib/api/admin.api";
import { LocaleSwitcher } from "@/components/ui/LocaleSwitcher";
import { ThemeToggle } from "@/components/ui/ThemeToggle";
import { Button } from "@/components/ui/Button";
import { ErpState } from "./ErpUi";
export function ErpSidebar({ children }: { children: React.ReactNode }) {
  const { t: copy, label } = useLocale();
const navigation = [
  ["01", "", copy("erp8")],
  ["02", "/don-hang", copy("erp9")],
  ["03", "/ho-tro", copy("erp10")],
  ["04", "/san-pham", copy("erp11")],
  ["05", "/khuyen-mai", copy("erp12")],
  ["06", "/doi-soat", copy("erp13")],
  ["07", "/cai-dat", copy("erp14")],
];
  const path = usePathname();
  const router = useRouter();
  const { user, loading, logout } = useAccount();
  const form = useAuthForm();
  const [menuOpen, setMenuOpen] = useState(false);
  const login = path === "/admin/dang-nhap";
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
  const retryAdminNotifications = adminNotifications.retry;
  useEffect(() => {
    if (login || user?.role !== "ADMIN") return;
    const timer = setInterval(retryAdminNotifications, 15000);
    return () => clearInterval(timer);
  }, [login, user?.role, retryAdminNotifications]);
  useEffect(() => {
    if (!loading && !login && (!user || user.mustChangePassword))
      router.replace("/admin/dang-nhap");
  }, [loading, login, user, router]);
  useEffect(() => {
    if (login || user?.role !== "STAFF") return;
    const timer = setInterval(retryNotifications, 15000);
    return () => clearInterval(timer);
  }, [login, user?.role, retryNotifications]);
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
                  <span>{number}</span>
                  {title}
                </Link>
              </div>
            );
          })}
        </nav>
        <Link href="/">{copy("erp27")}</Link>
        <Button
          variant="secondary"
          state={form.busy ? "loading" : "default"}
          onClick={() => {
            void form.run(async () => {
              await logout();
              router.replace("/admin/dang-nhap");
            });
          }}
        >
          {copy("erp28")}</Button>
        <ErpState error={form.error} />
      </aside>
      <div className="erp-column">
        <header className="erp-topbar">
          <form action="/admin/don-hang" method="get">
            <label className="sr-only" htmlFor="erp-search">
              {copy("erp29")}</label>
            <input
              className="ww-input"
              id="erp-search"
              name="q"
              type="search"
              placeholder={copy("erp30")}
            />
            <Button variant="secondary" type="submit">
              {copy("erp31")}</Button>
          </form>
          <div className="erp-actions">
            {user.role === "STAFF" && (
              <Link href="/admin/ho-tro" aria-live="polite">
                {notifications.data
                  ? `${notifications.data.data.awaitingConfirmation} ${copy("erp61")} · ${notifications.data.data.openLiveChats + notifications.data.data.openTickets} ${copy("erp66")}`
                  : copy("erp32")}
              </Link>
            )}
            {user.role === "ADMIN" && (
              <Link href="/admin/don-hang" aria-live="polite">
                {adminNotifications.data?.meta?.total ?? "—"} {copy("erp34")}</Link>
            )}
            <LocaleSwitcher /><ThemeToggle />
          </div>
        </header>
        <main id="erp-main" className="erp-main">
          {adminOnly && user.role !== "ADMIN" ? (
            <div className="erp-panel" role="alert">
              <h1>{copy("erp35")}</h1>
              <p>{copy("erp36")}</p>
            </div>
          ) : (
            children
          )}
        </main>
      </div>
    </div>
  );
}
