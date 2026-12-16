"use client";
import { useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { Search, X } from "lucide-react";
import { useAccount, useLocale } from "@/features/account/AppProviders";
import { adminApi } from "@/lib/api/admin.api";
import { staffApi } from "@/lib/api/staff.api";
import type { StaffOrder } from "@/types/support.types";
import type { UserProfile } from "@/types/auth.types";
import type { Product } from "@/types/catalog.types";

interface CmdProduct {
  id: string;
  titleVi: string;
  titleEn: string;
  slug: string;
  sku?: string;
}

export function CommandPalette({ open, onClose }: { open: boolean; onClose: () => void }) {
  const { t: copy, locale } = useLocale();
  const { user } = useAccount();
  const router = useRouter();
  const [query, setQuery] = useState("");
  const [orders, setOrders] = useState<StaffOrder[]>([]);
  const [products, setProducts] = useState<CmdProduct[]>([]);
  const [customers, setCustomers] = useState<UserProfile[]>([]);
  const [loading, setLoading] = useState(false);

  const isAdmin = user?.role === "ADMIN";

  const pages = useMemo(() => {
    const all = [
      { label: copy("erp8"), href: "/admin", adminOnly: false },
      { label: copy("erp9"), href: "/admin/don-hang", adminOnly: false },
      { label: copy("erp10"), href: "/admin/ho-tro", adminOnly: false },
      { label: copy("erp11"), href: "/admin/san-pham", adminOnly: false },
      { label: copy("erp12"), href: "/admin/khuyen-mai", adminOnly: true },
      { label: copy("erp13"), href: "/admin/doi-soat", adminOnly: true },
      { label: copy("erpAccountsNav"), href: "/admin/tai-khoan", adminOnly: true },
      { label: copy("erp14"), href: "/admin/cai-dat", adminOnly: true },
    ];
    return all.filter((item) => isAdmin || !item.adminOnly);
  }, [copy, isAdmin]);

  useEffect(() => {
    if (!open) {
      setQuery("");
      setOrders([]);
      setProducts([]);
      setCustomers([]);
      return;
    }
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [open, onClose]);

  useEffect(() => {
    if (!open || !user) return;
    const term = query.trim();
    if (term.length < 2) {
      setOrders([]);
      setProducts([]);
      setCustomers([]);
      setLoading(false);
      return;
    }
    let active = true;
    setLoading(true);
    const timer = window.setTimeout(() => {
      const lower = term.toLowerCase();
      const tasks: Promise<void>[] = [
        (isAdmin ? adminApi.orders({ q: term, limit: 5 }) : staffApi.orders({ q: term, limit: 5 }))
          .then((res) => {
            if (active) setOrders(res.data);
          })
          .catch(() => {
            if (active) setOrders([]);
          }),
      ];
      if (isAdmin) {
        tasks.push(
          adminApi
            .list("products", { limit: 100 })
            .then((res) => {
              if (!active) return;
              const matched = res.data
                .filter((p: Product) =>
                  [p.titleVi, p.titleEn, p.slug, ...p.variants.map((v) => v.sku)].join(" ").toLowerCase().includes(lower),
                )
                .slice(0, 5)
                .map((p: Product) => ({ id: p.id, titleVi: p.titleVi, titleEn: p.titleEn, slug: p.slug, sku: p.variants[0]?.sku }));
              setProducts(matched);
            })
            .catch(() => {
              if (active) setProducts([]);
            }),
          adminApi.customers
            .list({ limit: 50 })
            .then((res) => {
              if (!active) return;
              const matched = res.data
                .filter((u) => [u.fullName, u.email, u.phone ?? ""].join(" ").toLowerCase().includes(lower))
                .slice(0, 5);
              setCustomers(matched);
            })
            .catch(() => {
              if (active) setCustomers([]);
            }),
        );
      } else {
        tasks.push(
          staffApi
            .products({ q: term, limit: 5 })
            .then((res) => {
              if (!active) return;
              setProducts(res.data.map((p) => ({ id: p.id, titleVi: p.titleVi, titleEn: p.titleEn, slug: p.slug, sku: p.variants[0]?.sku })));
            })
            .catch(() => {
              if (active) setProducts([]);
            }),
        );
      }
      void Promise.all(tasks).finally(() => {
        if (active) setLoading(false);
      });
    }, 220);
    return () => {
      active = false;
      window.clearTimeout(timer);
    };
  }, [open, query, user, isAdmin]);

  if (!open) return null;

  const lower = query.trim().toLowerCase();
  const filteredPages = lower ? pages.filter((p) => p.label.toLowerCase().includes(lower) || p.href.includes(lower)) : pages;
  const hasAny = filteredPages.length > 0 || orders.length > 0 || products.length > 0 || customers.length > 0;

  const go = (href: string) => {
    onClose();
    router.push(href);
  };

  return (
    <div className="erp-cmd-backdrop" onClick={(e) => { if (e.target === e.currentTarget) onClose(); }}>
      <div className="erp-cmd-dialog" role="dialog" aria-modal="true" aria-label={copy("erpCmdOpen")}>
        <div className="erp-cmd-input-row">
          <Search size={17} aria-hidden="true" />
          <input
            autoFocus
            type="search"
            className="erp-cmd-input"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder={copy("erpCmdPlaceholder")}
            aria-label={copy("erpCmdOpen")}
          />
          <button type="button" className="ww-header-icon" aria-label={copy("close")} onClick={onClose}>
            <X size={16} aria-hidden="true" />
          </button>
        </div>

        <div className="erp-cmd-results">
          {loading && <p className="ww-muted erp-cmd-note">{copy("loading")}</p>}

          {filteredPages.length > 0 && (
            <div className="erp-cmd-group">
              <p className="erp-cmd-group-title">{copy("erpCmdPages")}</p>
              {filteredPages.map((p) => (
                <button key={p.href} type="button" className="erp-cmd-item" onClick={() => go(p.href)}>
                  <span>{p.label}</span>
                  <small className="ww-muted">{p.href}</small>
                </button>
              ))}
            </div>
          )}

          {orders.length > 0 && (
            <div className="erp-cmd-group">
              <p className="erp-cmd-group-title">{copy("erpCmdOrders")}</p>
              {orders.map((o) => (
                <button
                  key={o.id}
                  type="button"
                  className="erp-cmd-item"
                  onClick={() => go(`/admin/don-hang?q=${encodeURIComponent(o.orderCode)}`)}
                >
                  <span className="tabular-nums">
                    <strong>{o.orderCode}</strong> · {o.customerName}
                  </span>
                  <small className="erp-money">{o.finalAmount.toLocaleString(locale)}đ</small>
                </button>
              ))}
            </div>
          )}

          {products.length > 0 && (
            <div className="erp-cmd-group">
              <p className="erp-cmd-group-title">{copy("erpCmdProducts")}</p>
              {products.map((p) => (
                <button key={p.id} type="button" className="erp-cmd-item" onClick={() => go("/admin/san-pham")}>
                  <span>{locale === "vi" ? p.titleVi : p.titleEn || p.titleVi}</span>
                  {p.sku && <small className="ww-muted tabular-nums">{p.sku}</small>}
                </button>
              ))}
            </div>
          )}

          {customers.length > 0 && (
            <div className="erp-cmd-group">
              <p className="erp-cmd-group-title">{copy("erpCmdCustomers")}</p>
              {customers.map((u) => (
                <button key={u.id} type="button" className="erp-cmd-item" onClick={() => go("/admin/tai-khoan")}>
                  <span>{u.fullName}</span>
                  <small className="ww-muted">{u.email}</small>
                </button>
              ))}
            </div>
          )}

          {!loading && !hasAny && <p className="ww-muted erp-cmd-note">{copy("erpCmdEmpty")}</p>}
        </div>
      </div>
    </div>
  );
}
