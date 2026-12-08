import Link from 'next/link';
import { ArrowUpRight } from 'lucide-react';

const KPI_CELLS = [
  { index: '01', label: 'DOANH THU THUẦN (THÁNG)', value: '248.600.000đ', meta: '+14% SO VỚI THÁNG TRƯỚC', tone: '--accent-gold' },
  { index: '02', label: 'ĐƠN CHỜ XỬ LÝ / GIAO', value: '07 ĐƠN', meta: '02 HỎA TỐC TP.HCM', tone: '--accent-celestial' },
  { index: '03', label: 'SEPAY CHƯA KHỚP MÃ', value: '01 GD', meta: 'CẦN ĐỐI SOÁT GÁN TAY', tone: '--accent-error' },
  { index: '04', label: 'CẢNH BÁO TỒN THẤP', value: '03 SKU', meta: 'CHẠM NGƯỠNG TỐI THIỂU', tone: '--accent-rose' },
  { index: '05', label: 'ĐƠN ORDER QUÁ ETA', value: '01 ĐƠN', meta: 'CẦN GỬI MAIL BÁO TRỄ', tone: '--accent-gold' },
];

const ORDER_ROWS = [
  {
    code: 'WW-261207-01',
    customer: 'Minh Anh · VIP',
    shipping: 'SPX · Auto Freeship (Ứng ship)',
    amount: '773.000đ',
    status: 'PAID',
    dotVar: '--accent-celestial',
    action: 'Xác nhận & SPX',
    href: '/admin/don-hang',
  },
  {
    code: 'WW-261207-02',
    customer: 'Guest · 0983***451',
    shipping: 'Order (ETA 14/12) · SPX Toàn quốc',
    amount: '640.000đ',
    status: 'WAITING_RESTOCK',
    dotVar: '--accent-gold',
    action: 'Báo trễ ETA',
    href: '/admin/don-hang',
  },
  {
    code: 'WW-261206-19',
    customer: 'Lan Chi · 0938***007',
    shipping: 'Combo · SPX Toàn quốc',
    amount: '1.313.000đ',
    status: 'PENDING_RECONCILE',
    dotVar: '--accent-error',
    action: 'Khớp GD tay',
    href: '/admin/doi-soat',
  },
];

/**
 * Trang tổng quan Admin ERP áp dụng bố cục Hairline Matrix (NOCTRA × Moonlit Sanctuary).
 */
export default function AdminDashboardPage() {
  return (
    <div className="space-y-6">
      {/* Header Row */}
      <div
        className="flex flex-wrap items-end justify-between gap-4 border-b pb-4"
        style={{ borderColor: 'var(--border-subtle)' }}
      >
        <div>
          <p className="font-mono-meta text-[11px] uppercase tracking-widest" style={{ color: 'var(--accent-gold)' }}>
            01 / TỔNG QUAN VẬN HÀNH ERP
          </p>
          <h1 className="font-display mt-1 text-3xl font-bold" style={{ color: 'var(--text-primary)' }}>
            Điều hành Đơn hàng, Kho &amp; CSKH
          </h1>
        </div>
        <div className="flex flex-wrap gap-2">
          <Link
            href="/admin/cai-dat"
            className="inline-flex min-h-[40px] items-center border px-3.5 font-mono-meta text-xs uppercase tracking-wider"
            style={{
              backgroundColor: 'var(--bg-surface)',
              borderColor: 'var(--border-subtle)',
              color: 'var(--text-secondary)',
              borderRadius: '2px',
            }}
          >
            GIỮ CHỖ: 10 PHÚT
          </Link>
          <Link
            href="/admin/san-pham"
            className="inline-flex min-h-[40px] items-center gap-1.5 px-4 font-mono-meta text-xs font-semibold uppercase tracking-wider"
            style={{
              backgroundColor: 'var(--cta-bg)',
              color: 'var(--cta-text)',
              borderRadius: '2px',
            }}
          >
            <span>+ THÊM BỘ BÀI</span>
          </Link>
        </div>
      </div>

      {/* 5-Cell Unified Hairline KPI Strip (NOCTRA Feature Grid Pattern) */}
      <section
        aria-label="Chỉ số vận hành chính"
        className="grid border sm:grid-cols-2 lg:grid-cols-5"
        style={{
          backgroundColor: 'var(--bg-surface)',
          borderColor: 'var(--border-subtle)',
        }}
      >
        {KPI_CELLS.map((cell, idx) => (
          <div
            key={cell.index}
            className={`p-4 ${idx < 4 ? 'border-b lg:border-r lg:border-b-0' : ''}`}
            style={{ borderColor: 'var(--border-subtle)' }}
          >
            <div className="flex items-center justify-between font-mono-meta text-[10px] tracking-widest" style={{ color: 'var(--text-muted)' }}>
              <span>{cell.index}</span>
              <span>KPI</span>
            </div>
            <p className="mt-2 text-xs" style={{ color: 'var(--text-secondary)' }}>
              {cell.label}
            </p>
            <p className="tabular-nums mt-1 text-xl font-bold" style={{ color: `var(${cell.tone})` }}>
              {cell.value}
            </p>
            <p className="font-mono-meta mt-2 text-[10px] uppercase tracking-wider" style={{ color: 'var(--text-muted)' }}>
              {cell.meta}
            </p>
          </div>
        ))}
      </section>

      {/* High-Density Hairline Order Table */}
      <section
        className="border"
        style={{
          backgroundColor: 'var(--bg-surface)',
          borderColor: 'var(--border-subtle)',
        }}
      >
        <div
          className="flex flex-wrap items-center justify-between gap-3 border-b px-4 py-3"
          style={{ borderColor: 'var(--border-subtle)' }}
        >
          <span className="font-mono-meta text-xs uppercase tracking-wider" style={{ color: 'var(--text-primary)' }}>
            02 / HÀNG ĐỢI XỬ LÝ NHANH
          </span>
          <Link
            href="/admin/don-hang"
            className="inline-flex items-center gap-1 font-mono-meta text-[11px] uppercase tracking-wider"
            style={{ color: 'var(--accent-celestial)' }}
          >
            <span>MỞ TẤT CẢ ĐƠN</span>
            <ArrowUpRight className="h-3.5 w-3.5" />
          </Link>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full border-collapse text-left text-xs tabular-nums">
            <thead>
              <tr
                className="border-b font-mono-meta text-[10px] uppercase tracking-wider"
                style={{ backgroundColor: 'var(--bg-elevated)', borderColor: 'var(--border-subtle)', color: 'var(--text-muted)' }}
              >
                <th className="px-4 py-3">MÃ ĐƠN</th>
                <th className="px-4 py-3">KHÁCH HÀNG</th>
                <th className="px-4 py-3">GIAO VẬN &amp; LƯU Ý</th>
                <th className="px-4 py-3">TỔNG QR</th>
                <th className="px-4 py-3">TRẠNG THÁI</th>
                <th className="px-4 py-3 text-right">THAO TÁC</th>
              </tr>
            </thead>
            <tbody>
              {ORDER_ROWS.map((row) => (
                <tr key={row.code} className="border-b last:border-b-0" style={{ borderColor: 'var(--border-subtle)' }}>
                  <td className="px-4 py-3 font-mono-meta font-semibold" style={{ color: 'var(--text-primary)' }}>
                    {row.code}
                  </td>
                  <td className="px-4 py-3" style={{ color: 'var(--text-secondary)' }}>
                    {row.customer}
                  </td>
                  <td className="px-4 py-3" style={{ color: 'var(--text-secondary)' }}>
                    {row.shipping}
                  </td>
                  <td className="px-4 py-3 font-semibold" style={{ color: 'var(--accent-gold)' }}>
                    {row.amount}
                  </td>
                  <td className="px-4 py-3">
                    <span className="font-mono-meta inline-flex items-center gap-1.5 text-[11px]" style={{ color: `var(${row.dotVar})` }}>
                      <span className="h-1.5 w-1.5 rounded-full" style={{ backgroundColor: `var(${row.dotVar})` }} />
                      {row.status}
                    </span>
                  </td>
                  <td className="px-4 py-3 text-right">
                    <Link
                      href={row.href}
                      className="inline-flex min-h-[34px] items-center gap-1 border px-2.5 font-mono-meta text-[11px] uppercase"
                      style={{
                        borderColor: 'var(--border-subtle)',
                        color: 'var(--text-primary)',
                        borderRadius: '2px',
                      }}
                    >
                      <span>{row.action}</span>
                      <ArrowUpRight className="h-3 w-3" />
                    </Link>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      {/* Split Role & CSKH Reminder */}
      <section className="grid border md:grid-cols-2" style={{ backgroundColor: 'var(--bg-surface)', borderColor: 'var(--border-subtle)' }}>
        <div className="border-b p-5 md:border-r md:border-b-0" style={{ borderColor: 'var(--border-subtle)' }}>
          <span className="font-mono-meta text-[10px] uppercase tracking-widest" style={{ color: 'var(--accent-celestial)' }}>
            STAFF WORKSPACE · CSKH 2 LỚP
          </span>
          <p className="mt-2 text-sm font-semibold" style={{ color: 'var(--text-primary)' }}>
            02 hội thoại mới cần phản hồi (Live Chat ẩn danh &amp; Ticket 48h)
          </p>
          <p className="mt-1 text-xs" style={{ color: 'var(--text-secondary)' }}>
            STAFF trực tiếp xác nhận đơn, nhập mã SPX, sửa hộ địa chỉ (&lt; SHIPPING) và tra cứu kho Read-only.
          </p>
        </div>
        <div className="p-5">
          <span className="font-mono-meta text-[10px] uppercase tracking-widest" style={{ color: 'var(--accent-gold)' }}>
            ADMIN WORKSPACE · ĐỐI SOÁT &amp; KHO
          </span>
          <p className="mt-2 text-sm font-semibold" style={{ color: 'var(--text-primary)' }}>
            01 giao dịch SEPay lệch nội dung &amp; 03 SKU dưới ngưỡng tồn
          </p>
          <p className="mt-1 text-xs" style={{ color: 'var(--text-secondary)' }}>
            ADMIN giữ quyền đối soát tiền, duyệt hoàn tiền, import Excel Dry-run, cấu hình Holiday Mode &amp; Audit Log.
          </p>
        </div>
      </section>
    </div>
  );
}
