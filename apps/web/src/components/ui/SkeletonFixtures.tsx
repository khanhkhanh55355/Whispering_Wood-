'use client';

/**
 * Lightweight static DOM fixtures rendered ONLY during `npx boneyard-js build`
 * (`window.__BONEYARD_BUILD = true`) so Boneyard captures exact Noctra Woods
 * geometry without depending on live API latency.
 */
export function DeckGridFixture({ count = 3 }: { count?: number }) {
  return (
    <div className="ww-product-grid">
      {Array.from({ length: count }, (_, idx) => (
        <article className="ww-deck" key={idx}>
          <div className="ww-deck-media" style={{ minHeight: 280 }}>
            <span className="ww-stock">Có sẵn</span>
          </div>
          <div className="ww-deck-body">
            <h3>Whispering Woods Tarot Deck {idx + 1}</h3>
            <p className="ww-muted">RWS · NXB Chính Hãng · 78 lá mạ cạnh vàng</p>
            <div className="ww-price-row">
              <span className="ww-price tabular-nums">790.000 ₫</span>
              <span className="ww-text-link">Chi tiết ↗</span>
            </div>
          </div>
        </article>
      ))}
    </div>
  );
}

export function PdpFixture() {
  return (
    <div className="ww-stack">
      <div className="ww-pdp-layout">
        <div>
          <div className="ww-gallery-main ww-media-frame" style={{ minHeight: 380 }} />
          <div className="ww-thumbnails">
            {[0, 1, 2, 3].map(i => (
              <div key={i} className="ww-thumbnail" />
            ))}
          </div>
        </div>
        <section className="ww-stack">
          <p className="ww-eyebrow">RWS · USA</p>
          <h1>Whispering Woods Arcana Edition</h1>
          <p className="ww-muted">Arcana Tarot · Author · Publisher</p>
          <span className="ww-stock">Có sẵn</span>
          <div className="ww-price-row">
            <span className="ww-price ww-price-large tabular-nums">790.000 ₫</span>
            <span className="ww-vip">+790 điểm VIP</span>
          </div>
          <div className="ww-actions">
            <span className="ww-button" data-variant="secondary">Tiêu chuẩn</span>
            <span className="ww-button" data-variant="secondary">Sưu tầm</span>
          </div>
          <p>Bộ bài chính hãng định lượng giấy 350gsm kèm sách hướng dẫn đầy đủ.</p>
          <div className="ww-actions">
            <span className="ww-button">Mua ngay</span>
            <span className="ww-button" data-variant="secondary">Thêm vào giỏ</span>
          </div>
        </section>
      </div>
      <div className="ww-table-wrap">
        <table className="ww-compare">
          <thead>
            <tr>
              <th>Thông số</th>
              <th>Tiêu chuẩn</th>
              <th>Sưu tầm</th>
            </tr>
          </thead>
          <tbody>
            {['Số lá', 'Kích thước', 'Chất liệu', 'Mạ cạnh'].map(row => (
              <tr key={row}>
                <th>{row}</th>
                <td>78 lá · 70×120mm</td>
                <td>78 lá · Mạ vàng</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}

export function CartFixture() {
  return (
    <div className="ww-checkout-layout">
      <section className="ww-stack">
        {[1, 2].map(idx => (
          <article className="ww-cart-line ww-panel" key={idx}>
            <div>
              <p className="ww-eyebrow">0{idx}</p>
              <p>Whispering Woods Tarot · Bản tiêu chuẩn</p>
            </div>
            <div style={{ width: 96, height: 44 }} />
            <span className="ww-button" data-variant="secondary">Xóa</span>
          </article>
        ))}
      </section>
      <CartSummaryFixture />
    </div>
  );
}

export function CartSummaryFixture() {
  return (
    <aside className="ww-panel ww-summary">
      <h2>Tóm tắt đơn hàng</h2>
      <dl>
        <div>
          <dt>Tạm tính</dt>
          <dd>1.580.000 ₫</dd>
        </div>
        <div>
          <dt>Ưu đãi</dt>
          <dd>-79.000 ₫</dd>
        </div>
        <div>
          <dt>Vận chuyển</dt>
          <dd>Miễn phí</dd>
        </div>
        <div>
          <dt>Tổng thanh toán</dt>
          <dd className="ww-total">1.501.000 ₫</dd>
        </div>
      </dl>
    </aside>
  );
}

export function PolicyFixture() {
  return (
    <article className="ww-panel ww-policy-card">
      <div className="ww-policy-header">
        <h1>Chính sách mua hàng &amp; đổi trả 48 giờ</h1>
        <p className="ww-muted">Cập nhật lần cuối · 2026</p>
      </div>
      <div className="ww-policy-body">
        <h2>1. Quy định đặt hàng và thanh toán</h2>
        <p>Mọi đơn hàng tại Whispering Woods được thanh toán chuyển khoản VietQR tự động và giữ chỗ tồn kho nguyên tử.</p>
        <h2>2. Điều kiện bảo hành và đổi trả</h2>
        <p>Khách hàng vui lòng quay video mở hộp liền mạch trong vòng 48 giờ kể từ khi nhận hàng để được hỗ trợ nhanh nhất.</p>
      </div>
    </article>
  );
}

export function ErpKpiFixture() {
  return (
    <section className="erp-kpis">
      {['Doanh thu thuần', 'Đơn chờ xác nhận', 'SEPay lệch mã', 'Tồn kho thấp', 'Đơn quá ETA'].map(label => (
        <div key={label} className="erp-kpi-card">
          <span className="erp-kpi-head">
            <span className="erp-kpi-label">{label}</span>
            <span className="erp-kpi-arrow">↗</span>
          </span>
          <strong className="erp-kpi-value">24.800.000đ</strong>
        </div>
      ))}
    </section>
  );
}

export function ErpTableFixture({ cols = 6, rows = 5 }: { cols?: number; rows?: number }) {
  return (
    <div className="erp-table-wrap">
      <table className="erp-table">
        <thead>
          <tr>
            {Array.from({ length: cols }, (_, c) => (
              <th key={c}>Cột {c + 1}</th>
            ))}
          </tr>
        </thead>
        <tbody>
          {Array.from({ length: rows }, (_, r) => (
            <tr key={r}>
              {Array.from({ length: cols }, (_, c) => (
                <td key={c}>WW-261211-0{r + 1}</td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

export function ErpAnalyticsFixture() {
  return (
    <div className="erp-analytics">
      <dl className="analytics-summary">
        {Array.from({ length: 7 }, (_, i) => (
          <div key={i}>
            <dt>Chỉ số {i + 1}</dt>
            <dd>12.500.000 ₫</dd>
            <dd className="analytics-change">+12% · Kỳ trước</dd>
          </div>
        ))}
      </dl>
      <section className="erp-panel analytics-timeline">
        <h3>Doanh thu &amp; đơn hàng theo thời gian</h3>
        <div style={{ height: 220, width: '100%' }} />
      </section>
      <div className="analytics-columns">
        <section className="erp-panel">
          <h3>Phân bổ trạng thái</h3>
          <div style={{ height: 30, marginBlock: 16 }} />
          <ul className="analytics-list">
            {[0, 1, 2, 3].map(i => (
              <li key={i}>
                <span>Trạng thái {i + 1}</span>
                <span>12 · 25%</span>
              </li>
            ))}
          </ul>
        </section>
        <section className="erp-panel">
          <h3>Doanh thu theo danh mục</h3>
          <ul className="analytics-list">
            {[0, 1, 2, 3].map(i => (
              <li className="analytics-bar-row" key={i}>
                <div>
                  <span>Tarot</span>
                  <span>8.400.000 ₫</span>
                </div>
                <div style={{ height: 8, width: '100%' }} />
              </li>
            ))}
          </ul>
        </section>
      </div>
    </div>
  );
}

export function ErpInboxFixture() {
  return (
    <div className="erp-grid">
      <section className="erp-panel erp-form">
        {[0, 1, 2, 3].map(i => (
          <div key={i} className="erp-panel" style={{ padding: 12 }}>
            <strong>#TK-00{i + 1} · Khách hàng</strong>
            <p className="ww-muted">Hỏi về thời gian giao hàng dự kiến</p>
          </div>
        ))}
      </section>
      <section className="erp-panel erp-form">
        <div className="erp-conv-header">
          <strong>Hội thoại #TK-001</strong>
          <p className="ww-muted">Đang xử lý · Live Chat</p>
        </div>
        <div className="erp-messages">
          <article><p>Xin chào shop, bộ bài này còn sẵn không ạ?</p></article>
          <article data-sender="STAFF"><p>Chào bạn, bộ bài này hiện đang có sẵn tại kho ạ.</p></article>
        </div>
      </section>
    </div>
  );
}
