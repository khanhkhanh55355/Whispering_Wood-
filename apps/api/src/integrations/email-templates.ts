import { env } from '../config/env';
import type { EmailTemplate } from './ports';

type EmailData = Record<string, string | number | null | undefined>;

function escapeHtml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function safeHref(raw: unknown): string {
  const value = String(raw ?? '').trim();
  if (!/^https?:\/\//i.test(value)) return '';
  return escapeHtml(value);
}

function str(data: EmailData, key: string): string {
  return String(data[key] ?? '').trim();
}

function moneyVnd(value: unknown): string {
  return `${new Intl.NumberFormat('vi-VN').format(Number(value ?? 0))} VNĐ`;
}

function nl2br(value: string): string {
  return escapeHtml(value).replace(/\r?\n/g, '<br />');
}

function storefrontBaseUrl(): string {
  return env.CORS_ORIGIN.split(',')[0]?.trim().replace(/\/$/, '') || 'https://whisperingwoods.vn';
}

function greetingBlock(data: EmailData): string {
  const fullName = str(data, 'fullName');
  const label = fullName ? `Xin chào ${escapeHtml(fullName)},` : 'Xin chào bạn,';
  return `<p style="margin:0 0 16px;font-size:15px;line-height:1.7;color:#EAE4D7;">${label}</p>`;
}

function paragraph(text: string, muted = false): string {
  const color = muted ? '#9CA7B3' : '#D4CEC3';
  const size = muted ? '13px' : '15px';
  return `<p style="margin:0 0 16px;font-size:${size};line-height:1.7;color:${color};">${text}</p>`;
}

function ctaButton(label: string, href: string): string {
  if (!href) return '';
  return `
<table role="presentation" cellpadding="0" cellspacing="0" border="0" style="margin:24px 0 20px;">
  <tr>
    <td align="center" bgcolor="#EAE4D7" style="background-color:#EAE4D7;border:1px solid #C5B38A;">
      <a href="${href}" target="_blank" rel="noopener noreferrer" style="display:inline-block;padding:13px 28px;font-family:Georgia,'Times New Roman',serif;font-size:15px;font-weight:700;letter-spacing:0.4px;color:#11181F;text-decoration:none;">
        ${escapeHtml(label)}
      </a>
    </td>
  </tr>
</table>`;
}

function fallbackLinkBox(href: string): string {
  if (!href) return '';
  return `
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="margin:4px 0 18px;background-color:#11181F;border:1px solid #24303B;">
  <tr>
    <td style="padding:12px 14px;">
      <p style="margin:0 0 6px;font-size:12px;line-height:1.5;color:#8F9BA8;">Nếu nút bấm không hoạt động, bạn hãy sao chép và mở liên kết này trên trình duyệt:</p>
      <p style="margin:0;font-size:12px;line-height:1.5;word-break:break-all;">
        <a href="${href}" target="_blank" rel="noopener noreferrer" style="color:#C5B38A;text-decoration:underline;">${href}</a>
      </p>
    </td>
  </tr>
</table>`;
}

function detailRows(rows: Array<[string, string]>): string {
  const valid = rows.filter(([, value]) => value !== '');
  if (!valid.length) return '';
  const body = valid
    .map(
      ([label, value], index) => `
  <tr>
    <td style="padding:10px 14px;font-size:13px;color:#9CA7B3;border-top:${index === 0 ? 'none' : '1px solid #222D38'};white-space:nowrap;vertical-align:top;">${escapeHtml(label)}</td>
    <td style="padding:10px 14px;font-size:14px;color:#EAE4D7;font-weight:600;text-align:right;border-top:${index === 0 ? 'none' : '1px solid #222D38'};font-variant-numeric:tabular-nums;vertical-align:top;">${value}</td>
  </tr>`,
    )
    .join('');
  return `
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="margin:18px 0;background-color:#11181F;border:1px solid #24303B;">
  ${body}
</table>`;
}

function quoteBox(title: string, content: string): string {
  if (!content) return '';
  return `
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="margin:16px 0;background-color:#11181F;border-left:3px solid #C5B38A;border-top:1px solid #24303B;border-right:1px solid #24303B;border-bottom:1px solid #24303B;">
  <tr>
    <td style="padding:14px 16px;">
      <p style="margin:0 0 8px;font-size:11px;letter-spacing:1.4px;text-transform:uppercase;color:#C5B38A;">${escapeHtml(title)}</p>
      <p style="margin:0;font-size:14px;line-height:1.7;color:#E5DFD5;">${nl2br(content)}</p>
    </td>
  </tr>
</table>`;
}

interface HtmlTemplateSpec {
  kicker: string;
  heading: string;
  preheader: string;
  body: string;
}

function buildHtmlSpec(template: EmailTemplate, data: EmailData): HtmlTemplateSpec {
  const storeUrl = storefrontBaseUrl();
  const lookupHref = safeHref(`${storeUrl}/tra-cuu-don`);

  switch (template) {
    case 'AUTH_VERIFY': {
      const link = safeHref(data.link);
      return {
        kicker: 'XÁC THỰC TÀI KHOẢN',
        heading: 'Chào mừng đến với Whispering Woods',
        preheader: 'Xác thực địa chỉ email để hoàn tất kích hoạt tài khoản Whispering Woods của bạn.',
        body: [
          greetingBlock(data),
          paragraph(
            'Cảm ơn bạn đã đăng ký tài khoản tại <strong style="color:#EAE4D7;">Whispering Woods</strong>. Chỉ cần thêm một bước nhỏ để kích hoạt tài khoản — giúp bạn dễ dàng theo dõi đơn hàng, lưu bộ bài yêu thích, tích điểm thành viên và nhận ưu đãi sinh nhật từ shop.',
          ),
          ctaButton('Xác thực tài khoản', link),
          paragraph(
            'Liên kết xác thực có hiệu lực trong <strong style="color:#EAE4D7;">24 giờ</strong> và chỉ sử dụng một lần.',
            true,
          ),
          fallbackLinkBox(link),
          paragraph('Nếu bạn không thực hiện đăng ký này, bạn có thể yên tâm bỏ qua email này.', true),
        ].join(''),
      };
    }
    case 'AUTH_RESET': {
      const link = safeHref(data.link);
      return {
        kicker: 'BẢO MẬT TÀI KHOẢN',
        heading: 'Đặt lại mật khẩu của bạn',
        preheader: 'Liên kết đặt lại mật khẩu Whispering Woods (hiệu lực trong 15 phút).',
        body: [
          greetingBlock(data),
          paragraph(
            'Chúng tôi nhận được yêu cầu đặt lại mật khẩu cho tài khoản Whispering Woods gắn với email này. Nhấn vào nút bên dưới để tạo mật khẩu mới:',
          ),
          ctaButton('Đặt lại mật khẩu', link),
          paragraph(
            'Vì lý do bảo mật, liên kết này chỉ có hiệu lực trong <strong style="color:#EAE4D7;">15 phút</strong>.',
            true,
          ),
          fallbackLinkBox(link),
          paragraph('Nếu bạn không gửi yêu cầu này, hãy bỏ qua email — mật khẩu hiện tại của bạn vẫn giữ nguyên.', true),
        ].join(''),
      };
    }
    case 'ORDER_PAID': {
      const actualPaid = data.actualPaid === undefined ? data.finalAmount : data.actualPaid;
      const eta = str(data, 'expectedEtaText');
      const shippingNote = str(data, 'shippingNote');
      const items = str(data, 'items');
      return {
        kicker: 'XÁC NHẬN THANH TOÁN',
        heading: 'Thanh toán đơn hàng thành công',
        preheader: `Whispering Woods đã nhận thanh toán cho đơn ${str(data, 'orderCode')}.`,
        body: [
          greetingBlock(data),
          paragraph('Cảm ơn bạn đã đặt hàng tại Whispering Woods. Hệ thống đã ghi nhận thanh toán của bạn với thông tin dưới đây:'),
          detailRows([
            ['Mã đơn hàng', escapeHtml(str(data, 'orderCode'))],
            ['Tiền hàng sau ưu đãi', escapeHtml(moneyVnd(data.finalAmount))],
            ['Số tiền thực nhận', escapeHtml(moneyVnd(actualPaid))],
            ...(eta ? ([['Dự kiến hàng về', escapeHtml(eta)]] as Array<[string, string]>) : []),
          ]),
          quoteBox('Sản phẩm trong đơn', items),
          shippingNote ? paragraph(escapeHtml(shippingNote), true) : '',
          paragraph('Nhân viên CSKH của Whispering Woods sẽ liên hệ xác nhận đơn hàng trong thời gian sớm nhất.'),
          ctaButton('Tra cứu đơn hàng', lookupHref),
        ].join(''),
      };
    }
    case 'ORDER_SHIPPED': {
      const trackingCode = str(data, 'trackingCode');
      const trackingUrl = safeHref(data.trackingUrl);
      return {
        kicker: 'CẬP NHẬT VẬN CHUYỂN',
        heading: 'Đơn hàng của bạn đang trên đường giao',
        preheader: `Đơn hàng ${str(data, 'orderCode')} đã được Whispering Woods bàn giao vận chuyển.`,
        body: [
          greetingBlock(data),
          paragraph(
            trackingCode
              ? 'Đơn hàng của bạn đã được đóng gói cẩn thận và bàn giao cho đơn vị vận chuyển.'
              : 'Đơn hàng của bạn đã được bàn giao để giao hỏa tốc. Vui lòng giữ liên lạc điện thoại để nhận hàng.',
          ),
          detailRows([
            ['Mã đơn hàng', escapeHtml(str(data, 'orderCode'))],
            ...(trackingCode ? ([['Mã vận đơn', escapeHtml(trackingCode)]] as Array<[string, string]>) : []),
          ]),
          trackingUrl ? ctaButton('Tra cứu hành trình', trackingUrl) : ctaButton('Xem đơn hàng', lookupHref),
        ].join(''),
      };
    }
    case 'ORDER_ETA_DELAYED': {
      return {
        kicker: 'CẬP NHẬT LỊCH HÀNG VỀ',
        heading: 'Điều chỉnh ngày dự kiến giao hàng',
        preheader: `Cập nhật thời gian dự kiến mới cho đơn hàng ${str(data, 'orderCode')}.`,
        body: [
          greetingBlock(data),
          paragraph('Whispering Woods xin thông báo điều chỉnh thời gian dự kiến hàng về cho đơn đặt trước của bạn:'),
          detailRows([
            ['Mã đơn hàng', escapeHtml(str(data, 'orderCode'))],
            ['Dự kiến trước đó', escapeHtml(str(data, 'oldEta') || 'Chưa xác định')],
            ['Dự kiến mới', escapeHtml(str(data, 'expectedEtaText'))],
          ]),
          quoteBox('Lý do điều chỉnh', str(data, 'reason')),
          paragraph('Nếu bạn cần hỗ trợ thêm, hãy mở Ticket hoặc nhắn Live Chat trực tiếp trên website của shop.'),
          ctaButton('Tra cứu đơn hàng', lookupHref),
        ].join(''),
      };
    }
    case 'TICKET_REPLIED': {
      const orderCode = str(data, 'orderCode');
      return {
        kicker: 'HỖ TRỢ KHÁCH HÀNG',
        heading: 'Shop đã phản hồi yêu cầu hỗ trợ của bạn',
        preheader: `Phản hồi mới cho Ticket ${str(data, 'ticketCode')} từ Whispering Woods.`,
        body: [
          greetingBlock(data),
          detailRows([
            ['Mã hỗ trợ', escapeHtml(str(data, 'ticketCode'))],
            ...(orderCode ? ([['Mã đơn hàng', escapeHtml(orderCode)]] as Array<[string, string]>) : []),
          ]),
          quoteBox('Phản hồi từ Whispering Woods', str(data, 'message')),
          ctaButton('Xem đơn & phản hồi', lookupHref),
        ].join(''),
      };
    }
    case 'BACK_IN_STOCK': {
      const link = safeHref(data.link);
      const productLine = `${str(data, 'productTitle')} — ${str(data, 'variantName')}`;
      return {
        kicker: 'HÀNG ĐÃ VỀ LẠI KHO',
        heading: 'Bộ bài bạn chờ đã có sẵn trở lại',
        preheader: `${productLine} hiện đã có hàng tại Whispering Woods.`,
        body: [
          greetingBlock(data),
          paragraph('Tin vui từ Whispering Woods — phiên bản bộ bài bạn đăng ký nhận thông báo hiện đã có sẵn hàng trở lại:'),
          quoteBox('Sản phẩm có hàng', productLine),
          paragraph('Số lượng đợt về có hạn, bạn có thể xem chi tiết và đặt ngay trên website nhé.'),
          ctaButton('Xem chi tiết & đặt ngay', link),
        ].join(''),
      };
    }
    case 'SECURITY_ALERT': {
      const eventText = str(data, 'event') || 'Đã có hoạt động cần kiểm tra trên tài khoản hoặc hệ thống.';
      const actionHint =
        str(data, 'actionHint') ||
        'Nếu không phải bạn thực hiện, hãy đổi mật khẩu và liên hệ hỗ trợ Whispering Woods ngay.';
      return {
        kicker: 'CẢNH BÁO BẢO MẬT & VẬN HÀNH',
        heading: 'Thông báo cần kiểm tra ngay',
        preheader: eventText,
        body: [
          quoteBox('Chi tiết ghi nhận', eventText),
          paragraph(escapeHtml(actionHint)),
        ].join(''),
      };
    }
  }
}

export function emailHtml(template: EmailTemplate, data: EmailData): string {
  const spec = buildHtmlSpec(template, data);
  const storeHref = safeHref(storefrontBaseUrl());
  return `<!DOCTYPE html>
<html lang="vi">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width,initial-scale=1" />
  <meta name="color-scheme" content="dark" />
  <title>${escapeHtml(spec.heading)} — Whispering Woods</title>
</head>
<body style="margin:0;padding:0;background-color:#0F1419;color:#EAE4D7;font-family:Georgia,'Times New Roman',serif;-webkit-font-smoothing:antialiased;">
  <div style="display:none;max-height:0;overflow:hidden;opacity:0;mso-hide:all;">${escapeHtml(spec.preheader)}</div>
  <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" bgcolor="#0F1419" style="background-color:#0F1419;">
    <tr>
      <td align="center" style="padding:32px 16px;">
        <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="max-width:560px;background-color:#161E26;border:1px solid #2A3642;border-top:2px solid #C5B38A;">
          <tr>
            <td align="center" style="padding:28px 32px 22px;border-bottom:1px solid #24303B;">
              <p style="margin:0 0 6px;font-size:11px;letter-spacing:3px;text-transform:uppercase;color:#C5B38A;">Rừng Thì Thầm</p>
              <p style="margin:0;font-family:Georgia,'Times New Roman',serif;font-size:24px;font-weight:700;letter-spacing:2px;color:#EAE4D7;">WHISPERING WOODS</p>
            </td>
          </tr>
          <tr>
            <td style="padding:30px 32px 24px;">
              <p style="margin:0 0 10px;font-size:11px;letter-spacing:2px;text-transform:uppercase;color:#C5B38A;">${escapeHtml(spec.kicker)}</p>
              <h1 style="margin:0 0 22px;font-family:Georgia,'Times New Roman',serif;font-size:24px;line-height:1.35;font-weight:700;color:#F0EAE0;">${escapeHtml(spec.heading)}</h1>
              ${spec.body}
            </td>
          </tr>
          <tr>
            <td style="padding:20px 32px 26px;border-top:1px solid #24303B;background-color:#121920;">
              <p style="margin:0 0 6px;font-size:12px;line-height:1.6;color:#9CA7B3;">Whispering Woods — Bài Tarot, Oracle &amp; Lenormand chính hãng tại Việt Nam</p>
              <p style="margin:0;font-size:12px;line-height:1.6;color:#788592;">Email này được gửi tự động, vui lòng không trả lời trực tiếp.${
                storeHref
                  ? ` · <a href="${storeHref}" target="_blank" rel="noopener noreferrer" style="color:#C5B38A;text-decoration:none;">Ghé thăm cửa hàng</a>`
                  : ''
              }</p>
            </td>
          </tr>
        </table>
      </td>
    </tr>
  </table>
</body>
</html>`;
}
