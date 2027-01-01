"use client";
import { useEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { Plus, Search, X } from "lucide-react";
import { useAccount, useLocale } from "@/features/account/AppProviders";
import { acquireBodyScrollLock, trapFocusInContainer } from "@/components/ui/Modal";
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

interface CmdEntry {
  key: string;
  href: string;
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
  const [activeIndex, setActiveIndex] = useState(0);
  const dialogRef = useRef<HTMLDivElement>(null);

  const isAdmin = user?.role === "ADMIN";

  const pages = useMemo(() => {
    const all = [
      { label: copy("erp8"), href: "/admin", adminOnly: false, staffOnly: false },
      { label: copy("erp9"), href: "/admin/don-hang", adminOnly: false, staffOnly: false },
      { label: copy("erp10"), href: "/admin/ho-tro", adminOnly: false, staffOnly: true },
      { label: copy("erp11"), href: "/admin/san-pham", adminOnly: false, staffOnly: false },
      { label: copy("erp12"), href: "/admin/khuyen-mai", adminOnly: true, staffOnly: false },
      { label: copy("erp13"), href: "/admin/doi-soat", adminOnly: true, staffOnly: false },
      { label: copy("erpAccountsNav"), href: "/admin/tai-khoan", adminOnly: true, staffOnly: false },
      { label: copy("erp14"), href: "/admin/cai-dat", adminOnly: true, staffOnly: false },
    ];
    return all.filter((item) => (isAdmin ? !item.staffOnly : !item.adminOnly));
  }, [copy, isAdmin]);

  const quickActions = useMemo(() => {
    if (!isAdmin) return [];
    return [
      { label: copy("erpCmdNewProduct"), href: "/admin/san-pham?edit=new" },
      { label: copy("erpCmdNewVoucher"), href: "/admin/khuyen-mai?new=1" },
      { label: copy("erpCmdOpenReconcile"), href: "/admin/doi-soat" },
    ];
  }, [copy, isAdmin]);

  useEffect(() => {
    if (!open) {
      setQuery("");
      setOrders([]);
      setProducts([]);
      setCustomers([]);
      setActiveIndex(0);
      return;
    }
    const previous = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    const releaseScroll = acquireBodyScrollLock();
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
      else if (e.key === "Tab") trapFocusInContainer(dialogRef.current, e);
    };
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("keydown", onKey);
      releaseScroll();
      if (previous?.isConnected) previous.focus();
    };
  }, [open, onClose]);

  useEffect(() => {
    if (!open || !user) return;
    const term = query.trim();
    setActiveIndex(0);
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
      const tasks: Promise<void>[] = [
        (isAdmin ? adminApi.orders({ q: term, limit: 5 }, { quiet: true }) : staffApi.orders({ q: term, limit: 5 }, { quiet: true }))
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
            .products({ q: term, limit: 5 }, { quiet: true })
            .then((res) => {
              if (!active) return;
              const matched = res.data
                .slice(0, 5)
                .map((p: Product) => ({ id: p.id, titleVi: p.titleVi, titleEn: p.titleEn, slug: p.slug, sku: p.variants[0]?.sku }));
              setProducts(matched);
            })
            .catch(() => {
              if (active) setProducts([]);
            }),
          adminApi.customers
            .list({ q: term, limit: 5 }, { quiet: true })
            .then((res) => {
              if (active) setCustomers(res.data.slice(0, 5));
            })
            .catch(() => {
              if (active) setCustomers([]);
            }),
        );
      } else {
        tasks.push(
          staffApi
            .products({ q: term, limit: 5 }, { quiet: true })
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

  const lower = query.trim().toLowerCase();
  const filteredPages = useMemo(
    () => (lower ? pages.filter((p) => p.label.toLowerCase().includes(lower) || p.href.includes(lower)) : pages),
    [lower, pages],
  );
  const filteredActions = useMemo(
    () => (lower ? quickActions.filter((a) => a.label.toLowerCase().includes(lower)) : quickActions),
    [lower, quickActions],
  );

  const flatEntries = useMemo<CmdEntry[]>(() => {
    const list: CmdEntry[] = [];
    for (const a of filteredActions) list.push({ key: `act:${a.href}`, href: a.href });
    for (const p of filteredPages) list.push({ key: `page:${p.href}`, href: p.href });
    for (const o of orders) list.push({ key: `ord:${o.id}`, href: `/admin/don-hang?q=${encodeURIComponent(o.orderCode)}` });
    for (const p of products) {
      list.push({
        key: `prod:${p.id}`,
        href: isAdmin
          ? `/admin/san-pham?edit=${encodeURIComponent(p.id)}`
          : `/admin/san-pham?q=${encodeURIComponent(p.sku ?? p.titleVi)}`,
      });
    }
    for (const u of customers) {
      list.push({ key: `cust:${u.id}`, href: `/admin/tai-khoan?q=${encodeURIComponent(u.email)}` });
    }
    return list;
  }, [filteredActions, filteredPages, orders, products, customers, isAdmin]);

  if (!open) return null;

  const hasAny = flatEntries.length > 0;
  const indexByKey = new Map(flatEntries.map((entry, idx) => [entry.key, idx]));

  const go = (href: string) => {
    onClose();
    router.push(href);
  };

  return (
    <div className="erp-cmd-backdrop" onClick={(e) => { if (e.target === e.currentTarget) onClose(); }}>
      <div ref={dialogRef} className="erp-cmd-dialog" role="dialog" aria-modal="true" aria-label={copy("erpCmdOpen")}>
        <div className="erp-cmd-input-row">
          <Search size={17} aria-hidden="true" />
          <input
            autoFocus
            type="search"
            className="erp-cmd-input"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            onKeyDown={(e) => {
              if (!flatEntries.length) return;
              if (e.key === "ArrowDown") {
                e.preventDefault();
                setActiveIndex((prev) => (prev + 1) % flatEntries.length);
              } else if (e.key === "ArrowUp") {
                e.preventDefault();
                setActiveIndex((prev) => (prev - 1 + flatEntries.length) % flatEntries.length);
              } else if (e.key === "Enter") {
                e.preventDefault();
                const target = flatEntries[activeIndex] ?? flatEntries[0];
                if (target) go(target.href);
              }
            }}
            placeholder={copy("erpCmdPlaceholder")}
            aria-label={copy("erpCmdOpen")}
          />
          <button type="button" className="ww-header-icon" aria-label={copy("close")} onClick={onClose}>
            <X size={16} aria-hidden="true" />
          </button>
        </div>

        <div className="erp-cmd-results">
          {loading && <p className="ww-muted erp-cmd-note">{copy("loading")}</p>}

          {filteredActions.length > 0 && (
            <div className="erp-cmd-group">
              <p className="erp-cmd-group-title">{copy("erpCmdQuickActions")}</p>
              {filteredActions.map((a) => {
                const idx = indexByKey.get(`act:${a.href}`) ?? -1;
                return (
                  <button
                    key={a.href}
                    type="button"
                    className="erp-cmd-item"
                    data-active={idx === activeIndex ? "true" : undefined}
                    onMouseEnter={() => setActiveIndex(idx)}
                    onClick={() => go(a.href)}
                  >
                    <span className="erp-actions">
                      <Plus size={14} aria-hidden="true" />
                      <span>{a.label}</span>
                    </span>
                  </button>
                );
              })}
            </div>
          )}

          {filteredPages.length > 0 && (
            <div className="erp-cmd-group">
              <p className="erp-cmd-group-title">{copy("erpCmdPages")}</p>
              {filteredPages.map((p) => {
                const idx = indexByKey.get(`page:${p.href}`) ?? -1;
                return (
                  <button
                    key={p.href}
                    type="button"
                    className="erp-cmd-item"
                    data-active={idx === activeIndex ? "true" : undefined}
                    onMouseEnter={() => setActiveIndex(idx)}
                    onClick={() => go(p.href)}
                  >
                    <span>{p.label}</span>
                  </button>
                );
              })}
            </div>
          )}

          {orders.length > 0 && (
            <div className="erp-cmd-group">
              <p className="erp-cmd-group-title">{copy("erpCmdOrders")}</p>
              {orders.map((o) => {
                const idx = indexByKey.get(`ord:${o.id}`) ?? -1;
                return (
                  <button
                    key={o.id}
                    type="button"
                    className="erp-cmd-item"
                    data-active={idx === activeIndex ? "true" : undefined}
                    onMouseEnter={() => setActiveIndex(idx)}
                    onClick={() => go(`/admin/don-hang?q=${encodeURIComponent(o.orderCode)}`)}
                  >
                    <span className="tabular-nums">
                      <strong>{o.orderCode}</strong> · {o.customerName}
                    </span>
                    <small className="erp-money">{o.finalAmount.toLocaleString(locale)}đ</small>
                  </button>
                );
              })}
            </div>
          )}

          {products.length > 0 && (
            <div className="erp-cmd-group">
              <p className="erp-cmd-group-title">{copy("erpCmdProducts")}</p>
              {products.map((p) => {
                const idx = indexByKey.get(`prod:${p.id}`) ?? -1;
                const href = isAdmin
                  ? `/admin/san-pham?edit=${encodeURIComponent(p.id)}`
                  : `/admin/san-pham?q=${encodeURIComponent(p.sku ?? p.titleVi)}`;
                return (
                  <button
                    key={p.id}
                    type="button"
                    className="erp-cmd-item"
                    data-active={idx === activeIndex ? "true" : undefined}
                    onMouseEnter={() => setActiveIndex(idx)}
                    onClick={() => go(href)}
                  >
                    <span>{locale === "vi" ? p.titleVi : p.titleEn || p.titleVi}</span>
                    {p.sku && <small className="ww-muted tabular-nums">{p.sku}</small>}
                  </button>
                );
              })}
            </div>
          )}

          {customers.length > 0 && (
            <div className="erp-cmd-group">
              <p className="erp-cmd-group-title">{copy("erpCmdCustomers")}</p>
              {customers.map((u) => {
                const idx = indexByKey.get(`cust:${u.id}`) ?? -1;
                return (
                  <button
                    key={u.id}
                    type="button"
                    className="erp-cmd-item"
                    data-active={idx === activeIndex ? "true" : undefined}
                    onMouseEnter={() => setActiveIndex(idx)}
                    onClick={() => go(`/admin/tai-khoan?q=${encodeURIComponent(u.email)}`)}
                  >
                    <span>{u.fullName}</span>
                    <small className="ww-muted">{u.email}</small>
                  </button>
                );
              })}
            </div>
          )}

          {!loading && !hasAny && <p className="ww-muted erp-cmd-note">{copy("erpCmdEmpty")}</p>}
        </div>
        <div className="erp-cmd-foot">
          <small className="ww-muted">{copy("erpCmdKeyHint")}</small>
        </div>
      </div>
    </div>
  );
}
