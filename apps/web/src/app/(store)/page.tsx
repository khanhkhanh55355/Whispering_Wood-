import Link from 'next/link';
import { ArrowUpRight, ShieldCheck, Sparkles, Truck, Clock } from 'lucide-react';

const ARCHED_CATEGORIES = [
  { index: '01', name: 'TAROT', sub: '24 bộ · RWS, Thoth, Marseille', href: '/san-pham?category=tarot', accent: 'var(--accent-gold)' },
  { index: '02', name: 'ORACLE', sub: '12 bộ · Thông điệp trực giác', href: '/san-pham?category=oracle', accent: 'var(--accent-celestial)' },
  { index: '03', name: 'LENORMAND', sub: '08 bộ · Dự đoán 36 lá', href: '/san-pham?category=lenormand', accent: 'var(--accent-gold)' },
  { index: '04', name: 'PHỤ KIỆN', sub: 'Túi nhung, khăn trải, đá', href: '/san-pham?category=phu-kien', accent: 'var(--accent-celestial)' },
];

const FEATURED_DECKS = [
  {
    index: '01',
    title: 'Luminous Realms Tarot',
    subtitle: 'Miền Ánh Sáng · RWS · 78 lá + Sách in',
    price: '773.000đ',
    oldPrice: '968.000đ',
    status: 'CÓ SẴN · 4 BỘ',
    statusVar: '--accent-celestial',
    slug: 'luminous-realms-tarot',
  },
  {
    index: '02',
    title: 'Whispering Forest Tarot',
    subtitle: 'Khu Rừng Thì Thầm · RWS · 350gsm Cán mờ',
    price: '640.000đ',
    oldPrice: null,
    status: 'ORDER · ETA 10–14 NGÀY',
    statusVar: '--accent-gold',
    slug: 'whispering-forest-tarot',
  },
  {
    index: '03',
    title: 'Nocturne Arcana Tarot',
    subtitle: 'Ẩn Số Đêm Trăng · Thoth · Hộp nam châm',
    price: '920.000đ',
    oldPrice: null,
    status: 'PRE-ORDER · ETA 28/12',
    statusVar: '--accent-gold',
    slug: 'nocturne-arcana-tarot',
  },
];

/**
 * Trang chủ Storefront tối giản (NOCTRA × GAZU × SYNDICATE × NEONOVA) trên hệ màu Moonlit Sanctuary.
 */
export default function HomePage() {
  return (
    <main>
      {/* 1. EDITORIAL HERO (NOCTRA Indented Statement + GAZU Scale + Moonlit Riffle Frame) */}
      <section className="mx-auto max-w-7xl px-4 pt-10 pb-12 lg:px-8 lg:pt-14">
        <div
          className="border p-6 backdrop-blur-sm lg:p-10"
          style={{
            backgroundColor: 'var(--surface-glass)',
            borderColor: 'var(--border-subtle)',
          }}
        >
          <div className="flex flex-wrap items-center justify-between gap-2 border-b pb-4" style={{ borderColor: 'var(--border-subtle)' }}>
            <span className="font-mono-meta text-[11px] uppercase tracking-[0.2em]" style={{ color: 'var(--accent-gold)' }}>
              01 / TAROT OBSERVATORY · CHÍNH HÃNG 100%
            </span>
            <span className="font-mono-meta text-[11px] uppercase tracking-widest" style={{ color: 'var(--accent-celestial)' }}>
              ● FREESHIP SPX TỪ 2 BỘ
            </span>
          </div>

          <div className="mt-8 grid items-center gap-10 lg:grid-cols-[minmax(0,1.25fr)_minmax(0,0.9fr)]">
            <div>
              <h1
                className="font-display text-[clamp(2.4rem,5vw,4.2rem)] font-bold leading-[1.08] tracking-tight"
                style={{ color: 'var(--text-primary)' }}
              >
                Lắng nghe trực giác qua từng lá bài dưới ánh trăng dịu
              </h1>
              <p
                className="mt-5 max-w-xl text-sm leading-relaxed sm:pl-12 sm:text-base"
                style={{ color: 'var(--text-secondary)' }}
              >
                Không gian tuyển chọn bài Tarot chính hãng tối giản. Mọi bộ bài đều minh bạch định lượng giấy GSM, gia công mạ cạnh và thời gian hàng về (ETA).
              </p>

              <div className="mt-7 flex flex-wrap gap-3 sm:pl-12">
                <Link
                  href="/san-pham"
                  className="inline-flex min-h-[44px] items-center gap-2 px-6 py-2.5 font-mono-meta text-xs font-semibold uppercase tracking-wider"
                  style={{
                    backgroundColor: 'var(--cta-bg)',
                    color: 'var(--cta-text)',
                    borderRadius: '2px',
                  }}
                >
                  <span>KHÁM PHÁ BỘ BÀI</span>
                  <ArrowUpRight className="h-4 w-4" />
                </Link>
                <Link
                  href="/combo"
                  className="inline-flex min-h-[44px] items-center gap-2 border px-6 py-2.5 font-mono-meta text-xs font-semibold uppercase tracking-wider"
                  style={{
                    backgroundColor: 'var(--bg-surface)',
                    borderColor: 'var(--border-subtle)',
                    color: 'var(--text-primary)',
                    borderRadius: '2px',
                  }}
                >
                  <span>XEM COMBO ƯU ĐÃI</span>
                </Link>
              </div>
            </div>

            {/* Deep Navy Deck Frame (Invariably #1B314D - #2D4A6B in both Dark & Light mode) */}
            <div
              className="border p-6"
              style={{
                background: 'linear-gradient(145deg, var(--card-media-bg), var(--card-media-bg-end))',
                borderColor: 'var(--border-subtle)',
              }}
            >
              <div className="flex items-center justify-between font-mono-meta text-[11px] uppercase tracking-wider" style={{ color: '#BDCEE0' }}>
                <span>ARCANA ARCHIVE · 4 LÁ MẪU</span>
                <span style={{ color: '#EBD58D' }}>RIFFLE STAGE</span>
              </div>
              <div className="mt-6 grid grid-cols-4 items-end gap-2.5 pt-4">
                {[
                  { roman: '0', name: 'FOOL', sym: '✦', lifted: false, border: '#3B5A7D', symColor: '#6CCBC4' },
                  { roman: 'XVII', name: 'STAR', sym: '☾', lifted: true, border: '#EBD58D', symColor: '#EBD58D' },
                  { roman: 'XVIII', name: 'MOON', sym: '✧', lifted: false, border: '#C8A6E3', symColor: '#C8A6E3' },
                  { roman: 'XXI', name: 'WORLD', sym: '◈', lifted: false, border: '#6CCBC4', symColor: '#6CCBC4' },
                ].map((card) => (
                  <div
                    key={card.name}
                    className={`flex flex-col items-center justify-between border px-2 py-3 text-center transition-transform ${
                      card.lifted ? 'h-40 -translate-y-3' : 'h-34'
                    }`}
                    style={{
                      backgroundColor: card.lifted ? '#2D4A6B' : '#182B44',
                      borderColor: card.border,
                      color: card.symColor,
                      borderRadius: '6px',
                    }}
                  >
                    <span className="font-mono-meta text-[10px]">{card.roman}</span>
                    <span className="font-mono-meta text-[10px] tracking-widest" style={{ color: '#EDF2F7' }}>
                      {card.name}
                    </span>
                    <span className="text-sm">{card.sym}</span>
                  </div>
                ))}
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* 2. NEONOVA-STYLE TYPOGRAPHIC TICKER BAR */}
      <div
        className="border-y py-2.5"
        style={{
          backgroundColor: 'var(--bg-surface)',
          borderColor: 'var(--border-subtle)',
          color: 'var(--text-secondary)',
        }}
      >
        <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-4 px-4 font-mono-meta text-[11px] tracking-[0.16em] uppercase lg:px-8">
          <span>MINH BẠCH ĐỊNH LƯỢNG GSM &amp; ETA</span>
          <span style={{ color: 'var(--accent-gold)' }}>✦</span>
          <span>AUTO FREESHIP ≥ 2 BỘ</span>
          <span style={{ color: 'var(--accent-celestial)' }}>✦</span>
          <span>SEPAY VIETQR TỰ ĐỘNG 10 PHÚT</span>
          <span style={{ color: 'var(--accent-gold)' }}>✦</span>
          <span>HỖ TRỢ ĐỔI TRẢ 48 GIỜ</span>
        </div>
      </div>

      {/* 3. SYNDICATE-STYLE ARCHED CATEGORY PORTALS */}
      <section className="mx-auto max-w-7xl px-4 py-12 lg:px-8">
        <div className="mb-6 flex items-end justify-between border-b pb-4" style={{ borderColor: 'var(--border-subtle)' }}>
          <div>
            <p className="font-mono-meta text-[11px] uppercase tracking-widest" style={{ color: 'var(--accent-gold)' }}>
              02 / DANH MỤC CỐ ĐỊNH
            </p>
            <h2 className="font-display mt-1 text-3xl font-bold" style={{ color: 'var(--text-primary)' }}>
              Khám phá theo Hệ bài
            </h2>
          </div>
          <Link href="/san-pham" className="font-mono-meta text-xs uppercase tracking-wider" style={{ color: 'var(--accent-celestial)' }}>
            XEM TẤT CẢ [↗]
          </Link>
        </div>

        <div className="grid grid-cols-2 gap-5 lg:grid-cols-4 lg:gap-7">
          {ARCHED_CATEGORIES.map((cat) => (
            <Link
              key={cat.index}
              href={cat.href}
              className="group relative mx-auto block h-[416px] w-full max-w-[244px] overflow-hidden border transition-colors"
              style={{
                borderColor: 'var(--border-subtle)',
                borderRadius: '999px',
                background: 'linear-gradient(155deg, var(--card-media-bg), var(--card-media-bg-end))',
              }}
            >
              {/* 70% Top-Left Product Overview Visual */}
              <div className="relative flex h-full w-full flex-col items-start justify-start pt-7 pl-7 pr-12">
                <span className="font-mono-meta text-[10px] tracking-widest" style={{ color: cat.accent }}>
                  {cat.index}
                </span>
                <div
                  className="mt-6 flex h-36 w-24 flex-col items-center justify-between border p-3 transition-transform group-hover:-translate-y-1"
                  style={{
                    borderColor: cat.accent,
                    backgroundColor: '#182B44',
                    borderRadius: '6px',
                  }}
                >
                  <span className="font-mono-meta text-[9px]" style={{ color: cat.accent }}>
                    {cat.index}
                  </span>
                  <span className="text-xl" style={{ color: '#EDF2F7' }}>
                    ✦
                  </span>
                  <span className="font-mono-meta text-[8px] tracking-widest" style={{ color: '#BDCEE0' }}>
                    {cat.name}
                  </span>
                </div>
              </div>

              {/* 30% Bottom-Right Diagonal Details Wedge */}
              <div
                className="absolute inset-0 flex flex-col items-end justify-end pr-6 pb-9 pl-12 text-right"
                style={{
                  backgroundColor: 'var(--bg-surface)',
                  clipPath: 'polygon(100% 44%, 100% 100%, 0% 100%, 0% 88%)',
                }}
              >
                <div className="font-display text-xl font-bold tracking-wider" style={{ color: 'var(--text-primary)' }}>
                  {cat.name}
                </div>
                <div className="mt-0.5 text-[11px]" style={{ color: 'var(--text-muted)' }}>
                  {cat.sub}
                </div>
                <span className="font-mono-meta mt-1.5 text-[10px] uppercase tracking-widest" style={{ color: cat.accent }}>
                  [↗]
                </span>
              </div>

              {/* Crisp 1px Diagonal Hairline */}
              <svg
                viewBox="0 0 100 100"
                preserveAspectRatio="none"
                aria-hidden="true"
                className="pointer-events-none absolute inset-0 h-full w-full"
              >
                <line
                  x1="0"
                  y1="88"
                  x2="100"
                  y2="44"
                  stroke="var(--border-subtle)"
                  strokeWidth="1.2"
                  vectorEffect="non-scaling-stroke"
                />
              </svg>
            </Link>
          ))}
        </div>
      </section>

      {/* 4. GAZU × NOCTRA 4-COLUMN HAIRLINE TRUST STRIP */}
      <section className="mx-auto max-w-7xl px-4 pb-12 lg:px-8">
        <div
          className="grid border sm:grid-cols-2 lg:grid-cols-4"
          style={{
            backgroundColor: 'var(--bg-surface)',
            borderColor: 'var(--border-subtle)',
          }}
        >
          {[
            { icon: ShieldCheck, title: 'CHÍNH HÃNG 100%', desc: 'Kiểm định nguồn gốc US, EU, VN, JP, KR minh bạch.', color: '--accent-gold' },
            { icon: Truck, title: 'AUTO FREESHIP ≥ 2 BỘ', desc: 'Tự động miễn phí vận chuyển SPX Toàn quốc.', color: '--accent-celestial' },
            { icon: Clock, title: 'GIỮ TỒN 10 PHÚT', desc: 'Thanh toán SEPay QR khóa tồn kho nguyên tử.', color: '--accent-gold' },
            { icon: Sparkles, title: 'TÍCH ĐIỂM LÊN VIP', desc: '1.000đ = 1 điểm · Trọn đời ≥ 10.000 điểm.', color: '--accent-celestial' },
          ].map((item, idx) => {
            const Icon = item.icon;
            return (
              <div
                key={item.title}
                className={`p-6 ${idx < 3 ? 'border-b lg:border-r lg:border-b-0' : ''}`}
                style={{ borderColor: 'var(--border-subtle)' }}
              >
                <Icon className="h-5 w-5" style={{ color: `var(${item.color})` }} strokeWidth={1.5} />
                <h3 className="font-mono-meta mt-4 text-xs font-semibold tracking-wider uppercase" style={{ color: 'var(--text-primary)' }}>
                  {item.title}
                </h3>
                <p className="mt-1.5 text-xs leading-relaxed" style={{ color: 'var(--text-secondary)' }}>
                  {item.desc}
                </p>
              </div>
            );
          })}
        </div>
      </section>

      {/* 5. MINIMAL PRODUCT GRID (Zero Badge Clutter) */}
      <section className="mx-auto max-w-7xl px-4 pb-8 lg:px-8">
        <div className="mb-6 flex items-end justify-between border-b pb-4" style={{ borderColor: 'var(--border-subtle)' }}>
          <div>
            <p className="font-mono-meta text-[11px] uppercase tracking-widest" style={{ color: 'var(--accent-gold)' }}>
              03 / TUYỂN CHỌN NỔI BẬT
            </p>
            <h2 className="font-display mt-1 text-3xl font-bold" style={{ color: 'var(--text-primary)' }}>
              Bộ sưu tập Ánh Trăng
            </h2>
          </div>
          <span className="font-mono-meta text-xs uppercase" style={{ color: 'var(--accent-rose)' }}>
            FLASH SALE · 02:14:09
          </span>
        </div>

        <div className="grid gap-6 md:grid-cols-3">
          {FEATURED_DECKS.map((deck) => (
            <article
              key={deck.slug}
              className="flex flex-col border"
              style={{
                backgroundColor: 'var(--bg-surface)',
                borderColor: 'var(--border-subtle)',
              }}
            >
              <div
                className="relative flex aspect-[4/3] items-center justify-center border-b p-5"
                style={{
                  background: 'linear-gradient(145deg, var(--card-media-bg), var(--card-media-bg-end))',
                  borderColor: 'var(--border-subtle)',
                }}
              >
                <span
                  className="font-mono-meta absolute top-3 left-3 border px-2 py-0.5 text-[10px] uppercase tracking-wider"
                  style={{
                    borderColor: `var(${deck.statusVar})`,
                    color: `var(${deck.statusVar})`,
                    backgroundColor: '#182B44',
                  }}
                >
                  {deck.status}
                </span>
                <div
                  className="flex h-36 w-24 flex-col items-center justify-between border p-3"
                  style={{ borderColor: '#EBD58D', backgroundColor: '#182B44', borderRadius: '6px' }}
                >
                  <span className="font-mono-meta text-[10px]" style={{ color: '#EBD58D' }}>
                    {deck.index}
                  </span>
                  <span className="text-lg" style={{ color: '#8AC6EB' }}>
                    ✦
                  </span>
                  <span className="font-mono-meta text-[9px] tracking-widest" style={{ color: '#BDCEE0' }}>
                    TAROT
                  </span>
                </div>
              </div>

              <div className="flex flex-1 flex-col p-5">
                <h3 className="font-display text-xl font-bold" style={{ color: 'var(--text-primary)' }}>
                  {deck.title}
                </h3>
                <p className="mt-1 text-xs" style={{ color: 'var(--text-muted)' }}>
                  {deck.subtitle}
                </p>

                <div
                  className="mt-5 flex items-center justify-between border-t pt-4"
                  style={{ borderColor: 'var(--border-subtle)' }}
                >
                  <div className="tabular-nums">
                    <span className="text-base font-bold" style={{ color: 'var(--accent-gold)' }}>
                      {deck.price}
                    </span>
                    {deck.oldPrice ? (
                      <span className="ml-2 text-xs line-through" style={{ color: 'var(--text-muted)' }}>
                        {deck.oldPrice}
                      </span>
                    ) : null}
                  </div>
                  <Link
                    href={`/san-pham/${deck.slug}`}
                    className="inline-flex min-h-[38px] items-center gap-1 border px-3 font-mono-meta text-[11px] uppercase tracking-wider"
                    style={{
                      borderColor: 'var(--border-subtle)',
                      color: 'var(--text-primary)',
                    }}
                  >
                    <span>CHI TIẾT</span>
                    <ArrowUpRight className="h-3.5 w-3.5" />
                  </Link>
                </div>
              </div>
            </article>
          ))}
        </div>
      </section>
    </main>
  );
}
