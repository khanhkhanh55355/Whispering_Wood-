import Link from 'next/link';
import { MessageCircle, Search, ShoppingBag, User } from 'lucide-react';
import { ForestBackground } from '@/components/store/ForestBackground';
import { ThemeToggle } from '@/components/ui/ThemeToggle';

/**
 * Khung Storefront tối giản kết hợp nền rừng tương tác ForestBackground (z-0)
 * và cấu trúc Editorial Header / Oversized Wordmark Footer (NOCTRA × GAZU).
 */
export default function StoreLayout({ children }: { children: React.ReactNode }) {
  return (
    <div className="relative min-h-screen overflow-x-clip">
      <ForestBackground fixed />

      <div className="relative z-10 flex min-h-screen flex-col">
        {/* Top Utility Strip (GAZU-inspired ultra-thin hairline bar) */}
        <div
          className="border-b px-4 py-1.5 text-[11px]"
          style={{
            backgroundColor: 'var(--bg-surface)',
            borderColor: 'var(--border-subtle)',
            color: 'var(--text-muted)',
          }}
        >
          <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-2 font-mono-meta uppercase tracking-wider">
            <span className="inline-flex items-center gap-2">
              <span className="h-1.5 w-1.5 rounded-full" style={{ backgroundColor: 'var(--accent-gold)' }} />
              AUTO FREESHIP SPX ≥ 2 BỘ · CHỈ NHẬN SEPAY VIETQR (KHÔNG COD)
            </span>
            <div className="flex items-center gap-4">
              <Link href="/tra-cuu-don" className="hover:underline" style={{ color: 'var(--accent-celestial)' }}>
                TRA CỨU ĐƠN
              </Link>
              <Link href="/chinh-sach/mua-hang" className="hover:underline" style={{ color: 'var(--text-secondary)' }}>
                CHÍNH SÁCH 48H
              </Link>
            </div>
          </div>
        </div>

        {/* Minimal 3-Zone Editorial Header */}
        <header
          className="sticky top-0 z-30 border-b backdrop-blur-md"
          style={{
            backgroundColor: 'var(--surface-glass)',
            borderColor: 'var(--border-subtle)',
          }}
        >
          <div className="mx-auto flex max-w-7xl items-center justify-between gap-4 px-4 py-3 lg:px-8">
            {/* Left Categories (4 fixed categories) */}
            <nav aria-label="Danh mục chính" className="hidden items-center gap-5 md:flex">
              {[
                { label: 'TAROT', href: '/san-pham?category=tarot' },
                { label: 'ORACLE', href: '/san-pham?category=oracle' },
                { label: 'LENORMAND', href: '/san-pham?category=lenormand' },
                { label: 'PHỤ KIỆN', href: '/san-pham?category=phu-kien' },
                { label: 'COMBO', href: '/combo' },
              ].map((nav) => (
                <Link
                  key={nav.label}
                  href={nav.href}
                  className="font-mono-meta text-xs tracking-widest transition-colors"
                  style={{ color: 'var(--text-secondary)' }}
                >
                  {nav.label}
                </Link>
              ))}
            </nav>

            {/* Centered Brand Wordmark */}
            <Link href="/" className="flex flex-col items-start md:items-center">
              <span
                className="font-display text-2xl font-bold tracking-wide uppercase"
                style={{ color: 'var(--text-primary)' }}
              >
                WHISPERING WOODS
              </span>
              <span
                className="font-mono-meta text-[10px] tracking-[0.22em] uppercase"
                style={{ color: 'var(--accent-gold)' }}
              >
                ✦ TAROT OBSERVATORY · VI
              </span>
            </Link>

            {/* Right Minimal Utility Actions */}
            <div className="flex items-center gap-2">
              <Link
                href="/san-pham"
                aria-label="Tìm kiếm bộ bài"
                className="inline-flex min-h-[40px] min-w-[40px] items-center justify-center border px-2.5 transition-colors"
                style={{
                  backgroundColor: 'var(--bg-surface)',
                  borderColor: 'var(--border-subtle)',
                  color: 'var(--text-secondary)',
                  borderRadius: '2px',
                }}
              >
                <Search className="h-4 w-4" />
              </Link>
              <div
                className="hidden min-h-[40px] items-center gap-1.5 border px-3 font-mono-meta text-xs uppercase sm:inline-flex"
                style={{
                  backgroundColor: 'var(--bg-surface)',
                  borderColor: 'var(--border-subtle)',
                  color: 'var(--text-secondary)',
                  borderRadius: '2px',
                }}
              >
                <User className="h-3.5 w-3.5" />
                <Link href="/dang-nhap" className="hover:underline">
                  ĐĂNG NHẬP
                </Link>
                <span style={{ color: 'var(--text-muted)' }}>/</span>
                <Link href="/dang-ky" className="hover:underline">
                  ĐĂNG KÝ
                </Link>
              </div>
              <ThemeToggle compact />
              <Link
                href="/gio-hang"
                className="inline-flex min-h-[40px] items-center gap-2 px-3.5 font-mono-meta text-xs font-semibold uppercase tracking-wider"
                style={{
                  backgroundColor: 'var(--cta-bg)',
                  color: 'var(--cta-text)',
                  borderRadius: '2px',
                }}
              >
                <ShoppingBag className="h-3.5 w-3.5" />
                <span>GIỎ (0)</span>
              </Link>
            </div>
          </div>
        </header>

        {/* Page Content */}
        <div className="flex-1">{children}</div>

        {/* NOCTRA-Inspired Oversized Wordmark Footer */}
        <footer
          className="mt-16 border-t"
          style={{
            backgroundColor: 'var(--surface-glass)',
            borderColor: 'var(--border-subtle)',
          }}
        >
          <div className="mx-auto grid max-w-7xl gap-8 px-4 py-12 sm:grid-cols-2 lg:grid-cols-4 lg:px-8">
            <div>
              <p className="font-mono-meta text-[11px] uppercase tracking-widest" style={{ color: 'var(--accent-gold)' }}>
                01 / THƯƠNG HIỆU
              </p>
              <p className="mt-3 text-sm leading-relaxed" style={{ color: 'var(--text-secondary)' }}>
                Cửa hàng bài Tarot, Oracle &amp; Lenormand chính hãng tại Việt Nam. Minh bạch định lượng GSM, gia công cạnh và thời gian ETA.
              </p>
            </div>
            <div>
              <p className="font-mono-meta text-[11px] uppercase tracking-widest" style={{ color: 'var(--accent-gold)' }}>
                02 / DANH MỤC
              </p>
              <ul className="mt-3 space-y-2 text-sm" style={{ color: 'var(--text-secondary)' }}>
                <li><Link href="/san-pham?category=tarot">Bài Tarot chính hãng</Link></li>
                <li><Link href="/san-pham?category=oracle">Bài Oracle</Link></li>
                <li><Link href="/san-pham?category=lenormand">Bài Lenormand</Link></li>
                <li><Link href="/san-pham?category=phu-kien">Phụ kiện &amp; Combo</Link></li>
              </ul>
            </div>
            <div>
              <p className="font-mono-meta text-[11px] uppercase tracking-widest" style={{ color: 'var(--accent-gold)' }}>
                03 / HỖ TRỢ &amp; TRA CỨU
              </p>
              <ul className="mt-3 space-y-2 text-sm" style={{ color: 'var(--text-secondary)' }}>
                <li><Link href="/tra-cuu-don">Tra cứu đơn Guest</Link></li>
                <li><Link href="/chinh-sach/mua-hang">Chính sách SEPay &amp; Freeship</Link></li>
                <li><Link href="/chinh-sach/doi-tra">Chính sách đổi trả (48h)</Link></li>
                <li><Link href="/chinh-sach/bao-mat">Bảo mật thông tin</Link></li>
              </ul>
            </div>
            <div>
              <p className="font-mono-meta text-[11px] uppercase tracking-widest" style={{ color: 'var(--accent-gold)' }}>
                04 / B2B &amp; HỎA TỐC TP.HCM
              </p>
              <ul className="mt-3 space-y-2 font-mono-meta text-xs" style={{ color: 'var(--text-secondary)' }}>
                <li>HOTLINE / ZALO: 0909 888 777</li>
                <li>FANPAGE: FB.COM/WHISPERINGWOODS</li>
                <li>HỎA TỐC HCM: 09:00–21:00</li>
                <li>SINH NHẬT SHOP: 29/12</li>
              </ul>
            </div>
          </div>

          <div className="border-t px-4 py-6 lg:px-8" style={{ borderColor: 'var(--border-subtle)' }}>
            <div className="mx-auto max-w-7xl">
              <div
                className="font-display select-none text-center text-[clamp(2.4rem,8vw,6.2rem)] font-bold leading-none tracking-[0.06em] uppercase"
                style={{ color: 'var(--text-primary)', opacity: 0.9 }}
              >
                WHISPERING WOODS
              </div>
              <p
                className="mt-4 text-center font-mono-meta text-[11px] leading-relaxed"
                style={{ color: 'var(--text-muted)' }}
              >
                © 2026 WHISPERING WOODS · NỘI DUNG BÀI TAROT MANG TÍNH THAM KHẢO NGHỆ THUẬT &amp; CHIÊM NGHIỆM TINH THẦN (BR-012).
              </p>
            </div>
          </div>
        </footer>
      </div>

      {/* Fixed Bottom-Right Support Trigger (UI-ST-09) */}
      <Link
        href="/tra-cuu-don"
        aria-label="Hỗ trợ CSKH ẩn danh"
        className="fixed right-5 bottom-5 z-40 inline-flex min-h-[44px] items-center gap-2 border px-4 py-2.5 font-mono-meta text-xs font-semibold uppercase tracking-wider transition-transform hover:-translate-y-0.5"
        style={{
          backgroundColor: 'var(--cta-bg)',
          color: 'var(--cta-text)',
          borderColor: 'var(--border-subtle)',
          boxShadow: 'var(--card-shadow)',
          borderRadius: '2px',
        }}
      >
        <MessageCircle className="h-4 w-4" />
        <span>HỖ TRỢ</span>
        <span className="h-1.5 w-1.5 rounded-full" style={{ backgroundColor: 'var(--cta-text)' }} />
      </Link>
    </div>
  );
}
