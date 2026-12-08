"use client";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { useAccount } from "@/features/account/AppProviders";
import { useResource, useAuthForm } from "@/features/staff/useErp";
import { staffApi } from "@/lib/api/staff.api";
import { adminApi } from "@/lib/api/admin.api";
import { ThemeToggle } from "@/components/ui/ThemeToggle";
import { Button } from "@/components/ui/Button";
import { ErpState } from "./ErpUi";
const navigation = [
  ["01", "", "Tổng quan ERP"],
  ["02", "/don-hang", "Đơn hàng & SPX"],
  ["03", "/ho-tro", "CSKH 2 lớp"],
  ["04", "/san-pham", "Sản phẩm, Kho & Excel"],
  ["05", "/khuyen-mai", "Khuyến mãi & Loyalty"],
  ["06", "/doi-soat", "Đối soát SEPay"],
  ["07", "/cai-dat", "Nhân sự & Cài đặt"],
];
export function ErpSidebar({ children }: { children: React.ReactNode }) {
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
    return <p role="status">Đang chuyển đến đăng nhập nội bộ…</p>;
  if (user.role === "MEMBER")
    return (
      <div className="erp-panel">
        <h1>403 · Khu vực nội bộ</h1>
        <p>Tài khoản Member không có quyền vào ERP.</p>
        <Link href="/">Về cửa hàng</Link>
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
        Đến nội dung
      </a>
      <aside className="erp-sidebar">
        <Link href="/admin" className="erp-brand">
          WW·ERP
        </Link>
        <p className="erp-role">
          {user.role} · {user.fullName}
        </p>
        <Button
          className="erp-menu-toggle"
          variant="secondary"
          aria-expanded={menuOpen}
          aria-controls="erp-navigation"
          onClick={() => setMenuOpen((value) => !value)}
        >
          Menu ERP
        </Button>
        <nav
          id="erp-navigation"
          data-open={menuOpen}
          aria-label="Điều hướng ERP"
        >
          {navigation.map(([number, suffix, title], index) => {
            if (user.role === "STAFF" && index > 3) return null;
            return (
              <div key={number}>
                {(index === 0 || index === 3) && (
                  <p className="erp-group">
                    {index === 0
                      ? "VẬN HÀNH · STAFF & ADMIN"
                      : user.role === "ADMIN"
                        ? "KHO & TÀI CHÍNH · ADMIN"
                        : "KHO · CHỈ XEM"}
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
        <Link href="/">Về cửa hàng ↗</Link>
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
          Đăng xuất
        </Button>
        <ErpState error={form.error} />
      </aside>
      <div className="erp-column">
        <header className="erp-topbar">
          <form action="/admin/don-hang" method="get">
            <label className="sr-only" htmlFor="erp-search">
              Tìm mã đơn, tên, SĐT
            </label>
            <input
              className="ww-input"
              id="erp-search"
              name="q"
              type="search"
              placeholder="Tìm mã đơn, tên, SĐT…"
            />
            <Button variant="secondary" type="submit">
              Tìm
            </Button>
          </form>
          <div className="erp-actions">
            {user.role === "STAFF" && (
              <Link href="/admin/ho-tro" aria-live="polite">
                {notifications.data
                  ? `${notifications.data.data.awaitingConfirmation} đơn chờ · ${notifications.data.data.openLiveChats + notifications.data.data.openTickets} hội thoại mở`
                  : "Hộp thư CSKH"}
              </Link>
            )}
            {user.role === "ADMIN" && (
              <Link href="/admin/don-hang" aria-live="polite">
                {adminNotifications.data?.meta?.total ?? "—"} đơn chờ xác nhận
              </Link>
            )}
            <ThemeToggle />
          </div>
        </header>
        <main id="erp-main" className="erp-main">
          {adminOnly && user.role !== "ADMIN" ? (
            <div className="erp-panel" role="alert">
              <h1>403 · Chỉ dành cho Admin</h1>
              <p>Bạn có thể tiếp tục xử lý đơn, hỗ trợ khách và xem tồn kho.</p>
            </div>
          ) : (
            children
          )}
        </main>
      </div>
    </div>
  );
}
