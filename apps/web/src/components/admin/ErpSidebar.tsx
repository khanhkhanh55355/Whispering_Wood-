'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { ArrowUpRight } from 'lucide-react';
import { ThemeToggle } from '@/components/ui/ThemeToggle';

interface NavGroup {
  group: string;
  roleTag: string;
  items: { index: string; href: string; label: string; count?: string; dotVar?: string }[];
}

const ADMIN_NAV: NavGroup[] = [
  {
    group: 'VẬN HÀNH · STAFF & ADMIN',
    roleTag: 'STAFF',
    items: [
      { index: '01', href: '/admin', label: 'Tổng quan ERP' },
      { index: '02', href: '/admin/don-hang', label: 'Đơn hàng & SPX', count: '07', dotVar: '--accent-gold' },
      { index: '03', href: '/admin/ho-tro', label: 'CSKH 2 lớp & Ticket', count: '02', dotVar: '--accent-celestial' },
    ],
  },
  {
    group: 'KHO, GIÁ & TÀI CHÍNH · ADMIN',
    roleTag: 'ADMIN',
    items: [
      { index: '04', href: '/admin/san-pham', label: 'Sản phẩm, Kho & Excel', count: '03', dotVar: '--accent-rose' },
      { index: '05', href: '/admin/khuyen-mai', label: 'Voucher & Flash Sale' },
      { index: '06', href: '/admin/doi-soat', label: 'Đối soát SEPay & Hoàn', count: '01', dotVar: '--accent-error' },
      { index: '07', href: '/admin/cai-dat', label: 'Nhân sự, Chính sách & Audit' },
    ],
  },
];

/**
 * Khung điều hướng ERP tối giản theo phong cách Hairline Matrix (NOCTRA × Moonlit Sanctuary).
 * Tách rạch ròi nhóm quyền STAFF và ADMIN; tự ẩn chrome trên trang `/admin/dang-nhap`.
 */
export function ErpSidebar({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  if (pathname?.startsWith('/admin/dang-nhap')) {
    return <div className="min-h-screen">{children}</div>;
  }

  return (
    <div
      className="min-h-screen lg:grid lg:grid-cols-[248px_minmax(0,1fr)]"
      style={{ backgroundColor: 'var(--bg-canvas)', color: 'var(--text-primary)' }}
    >
      {/* Left Minimal Hairline Sidebar */}
      <aside
        className="flex flex-col border-b lg:border-b-0 lg:border-r"
        style={{ backgroundColor: 'var(--bg-surface)', borderColor: 'var(--border-subtle)' }}
      >
        <div
          className="flex h-14 items-center justify-between border-b px-5"
          style={{ borderColor: 'var(--border-subtle)' }}
        >
          <Link href="/admin" className="flex items-baseline gap-2">
            <span className="font-display text-xl font-bold tracking-tight" style={{ color: 'var(--text-primary)' }}>
              WW·ERP
            </span>
            <span className="font-mono-meta text-[10px] uppercase tracking-widest" style={{ color: 'var(--accent-gold)' }}>
              OBSERVATORY
            </span>
          </Link>
          <span
            className="inline-flex items-center gap-1.5 font-mono-meta text-[10px] uppercase"
            style={{ color: 'var(--accent-celestial)' }}
          >
            <span className="h-1.5 w-1.5 rounded-full" style={{ backgroundColor: 'var(--accent-celestial)' }} />
            LIVE
          </span>
        </div>

        <nav aria-label="Điều hướng Admin ERP" className="flex-1 divide-y" style={{ borderColor: 'var(--border-subtle)' }}>
          {ADMIN_NAV.map((section) => (
            <div key={section.group} className="px-3 py-4" style={{ borderColor: 'var(--border-subtle)' }}>
              <div className="mb-2 flex items-center justify-between px-2">
                <span className="font-mono-meta text-[10px] tracking-widest uppercase" style={{ color: 'var(--text-muted)' }}>
                  {section.group}
                </span>
              </div>
              <ul className="space-y-0.5">
                {section.items.map((item) => {
                  const isActive = item.href === '/admin' ? pathname === '/admin' : pathname?.startsWith(item.href);
                  return (
                    <li key={item.href}>
                      <Link
                        href={item.href}
                        className="flex min-h-[40px] items-center justify-between px-2.5 py-2 text-[13px] transition-colors"
                        style={{
                          backgroundColor: isActive ? 'var(--bg-elevated)' : 'transparent',
                          color: isActive ? 'var(--accent-gold)' : 'var(--text-secondary)',
                          borderLeft: isActive ? '2px solid var(--accent-gold)' : '2px solid transparent',
                        }}
                      >
                        <span className="flex items-center gap-2.5 truncate">
                          <span className="font-mono-meta text-[11px]" style={{ color: 'var(--text-muted)' }}>
                            {item.index}
                          </span>
                          <span className="truncate font-medium">{item.label}</span>
                        </span>
                        {item.count ? (
                          <span
                            className="font-mono-meta inline-flex items-center gap-1 text-[11px]"
                            style={{ color: `var(${item.dotVar || '--text-muted'})` }}
                          >
                            <span
                              className="h-1.5 w-1.5 rounded-full"
                              style={{ backgroundColor: `var(${item.dotVar || '--text-muted'})` }}
                            />
                            {item.count}
                          </span>
                        ) : null}
                      </Link>
                    </li>
                  );
                })}
              </ul>
            </div>
          ))}
        </nav>

        <div className="border-t p-4" style={{ borderColor: 'var(--border-subtle)' }}>
          <Link
            href="/"
            className="flex min-h-[40px] items-center justify-between border px-3 py-2 font-mono-meta text-[11px] uppercase tracking-wider transition-colors"
            style={{
              borderColor: 'var(--border-subtle)',
              color: 'var(--text-secondary)',
              borderRadius: '2px',
            }}
          >
            <span>Về Storefront</span>
            <ArrowUpRight className="h-3.5 w-3.5" />
          </Link>
        </div>
      </aside>

      {/* Main Column */}
      <div className="flex min-w-0 flex-col">
        <header
          className="flex h-14 flex-wrap items-center justify-between gap-3 border-b px-5 lg:px-7"
          style={{ backgroundColor: 'var(--bg-surface)', borderColor: 'var(--border-subtle)' }}
        >
          <div className="flex items-center gap-3">
            <span className="font-mono-meta text-[11px] uppercase tracking-widest" style={{ color: 'var(--text-muted)' }}>
              TÌM NHANH:
            </span>
            <input
              type="search"
              placeholder="Mã đơn WW-..., SĐT, SPX, SKU..."
              aria-label="Tìm kiếm nhanh đơn hàng hoặc SKU"
              className="h-9 w-64 max-w-full border px-3 text-xs outline-none sm:w-80"
              style={{
                backgroundColor: 'var(--bg-canvas)',
                borderColor: 'var(--border-subtle)',
                color: 'var(--text-primary)',
                borderRadius: '2px',
              }}
            />
          </div>

          <div className="flex items-center gap-2.5">
            <span
              className="hidden items-center gap-1.5 border px-2.5 py-1.5 font-mono-meta text-[11px] uppercase sm:inline-flex"
              style={{
                borderColor: 'var(--border-subtle)',
                color: 'var(--accent-celestial)',
                borderRadius: '2px',
              }}
            >
              <span className="h-1.5 w-1.5 rounded-full" style={{ backgroundColor: 'var(--accent-celestial)' }} />
              Đang mở nhận đơn
            </span>
            <ThemeToggle />
          </div>
        </header>

        <main className="min-w-0 flex-1 p-5 lg:p-7">{children}</main>
      </div>
    </div>
  );
}

export default ErpSidebar;
