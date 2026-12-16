import { env } from '../config/env';
import { AppError } from '../lib/errors';
export type EmailTemplate =
  | 'AUTH_VERIFY'
  | 'AUTH_RESET'
  | 'ORDER_PAID'
  | 'ORDER_SHIPPED'
  | 'ORDER_ETA_DELAYED'
  | 'TICKET_REPLIED'
  | 'BACK_IN_STOCK';
const titles: Record<EmailTemplate, string> = {
  AUTH_VERIFY: 'Xác thực tài khoản',
  AUTH_RESET: 'Đặt lại mật khẩu',
  ORDER_PAID: 'Thanh toán thành công',
  ORDER_SHIPPED: 'Đơn hàng đã được gửi',
  ORDER_ETA_DELAYED: 'Cập nhật ngày giao hàng dự kiến',
  TICKET_REPLIED: 'Phản hồi yêu cầu hỗ trợ',
  BACK_IN_STOCK: 'Sản phẩm bạn quan tâm đã có hàng lại',
};
function emailText(
  template: EmailTemplate,
  data: Record<string, string | number | null | undefined>,
) {
  const value = (key: string) => String(data[key] ?? '');
  const money = (key: string) =>
    `${new Intl.NumberFormat('vi-VN').format(Number(data[key] ?? 0))} VNĐ`;
  let lines: string[];
  switch (template) {
    case 'AUTH_VERIFY':
      lines = [
        'Vui lòng mở liên kết dưới đây để xác thực email của bạn:',
        value('link'),
        'Nếu bạn không đăng ký tài khoản, hãy bỏ qua email này.',
      ];
      break;
    case 'AUTH_RESET':
      lines = [
        'Vui lòng mở liên kết dưới đây để đặt lại mật khẩu. Liên kết có hiệu lực trong 15 phút:',
        value('link'),
        'Nếu bạn không yêu cầu đặt lại mật khẩu, hãy bỏ qua email này.',
      ];
      break;
    case 'ORDER_PAID':
      lines = [
        `Mã đơn: ${value('orderCode')}`,
        `Tiền hàng sau ưu đãi: ${money('finalAmount')}`,
        `Thực nhận: ${money(data.actualPaid === undefined ? 'finalAmount' : 'actualPaid')}`,
        `Sản phẩm:\n${value('items')}`,
        ...(data.expectedEtaText ? [`Dự kiến hàng về: ${value('expectedEtaText')}`] : []),
        value('shippingNote'),
        'Nhân viên CSKH sẽ liên hệ xác nhận đơn hàng trong thời gian sớm nhất.',
      ];
      break;
    case 'ORDER_SHIPPED':
      lines = [
        `Mã đơn: ${value('orderCode')}`,
        ...(data.trackingCode
          ? [`Mã vận đơn: ${value('trackingCode')}`, `Tra cứu hành trình: ${value('trackingUrl')}`]
          : ['Đơn hàng đã được bàn giao để giao hỏa tốc.']),
      ];
      break;
    case 'ORDER_ETA_DELAYED':
      lines = [
        `Mã đơn: ${value('orderCode')}`,
        `ETA trước đó: ${value('oldEta') || 'Chưa xác định'}`,
        `ETA mới: ${value('expectedEtaText')}`,
        `Lý do: ${value('reason')}`,
        'Bạn có thể gửi Ticket hoặc nhắn Live Chat để được hỗ trợ.',
      ];
      break;
    case 'TICKET_REPLIED':
      lines = [
        `Mã Ticket: ${value('ticketCode')}`,
        ...(data.orderCode ? [`Mã đơn: ${value('orderCode')}`] : []),
        `Phản hồi của shop:\n${value('message')}`,
        `Xem đơn và phản hồi: ${env.CORS_ORIGIN.split(',')[0]!.trim()}/tra-cuu-don`,
      ];
      break;
    case 'BACK_IN_STOCK':
      lines = [
        `Bộ bài: ${value('productTitle')} — ${value('variantName')}`,
        'Phiên bản bạn đăng ký nhận thông báo hiện đã có sẵn hàng tại Whispering Woods.',
        `Xem chi tiết & đặt ngay: ${value('link')}`,
      ];
      break;
  }
  return `${titles[template]}\n\n${lines.filter(Boolean).join('\n\n')}\n\nWhispering Woods`;
}
export async function sendEmail(
  template: EmailTemplate,
  to: string,
  data: Record<string, string | number | null | undefined>,
) {
  if (!env.RESEND_API_KEY) {
    if (env.NODE_ENV === 'production')
      throw new AppError(503, 'EMAIL_NOT_CONFIGURED', 'Email chưa được cấu hình.');
    if (env.NODE_ENV !== 'test') console.info(JSON.stringify({ event: 'email_skipped', template }));
    return;
  }
  const response = await fetch('https://api.resend.com/emails', {
    method: 'POST',
    headers: { Authorization: `Bearer ${env.RESEND_API_KEY}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({
      from: env.RESEND_FROM_EMAIL,
      to,
      subject: `${titles[template]} — Whispering Woods`,
      text: emailText(template, data),
    }),
    signal: AbortSignal.timeout(10000),
  });
  if (!response.ok)
    throw new AppError(502, 'EMAIL_DELIVERY_FAILED', 'Không gửi được email. Vui lòng thử lại.');
}
