import { prisma } from '../lib/prisma';
import { env } from '../config/env';
import { AppError } from '../lib/errors';
import { logger } from '../lib/logger';
import { emailHtml } from './email-templates';
import type { EmailTemplate, EmailProvider } from './ports';
export type { EmailTemplate } from './ports';
export { emailHtml } from './email-templates';
const titles: Record<EmailTemplate, string> = {
  AUTH_VERIFY: 'Xác thực tài khoản',
  AUTH_RESET: 'Đặt lại mật khẩu',
  SECURITY_ALERT: 'Cảnh báo bảo mật & vận hành',
  ORDER_PAID: 'Thanh toán thành công',
  ORDER_SHIPPED: 'Đơn hàng đã được gửi',
  ORDER_ETA_DELAYED: 'Cập nhật ngày giao hàng dự kiến',
  TICKET_REPLIED: 'Phản hồi yêu cầu hỗ trợ',
  BACK_IN_STOCK: 'Sản phẩm bạn quan tâm đã có hàng lại',
};
type EmailTemplateBuilder = (data: Record<string, string | number | null | undefined>) => string[];
export const emailTemplateBuilders: Record<EmailTemplate, EmailTemplateBuilder> = {
  SECURITY_ALERT: (data) => [
    String(data.event ?? 'Đã có hoạt động cần kiểm tra trên tài khoản hoặc hệ thống.'),
    String(
      data.actionHint ??
        'Nếu không phải bạn thực hiện, hãy đổi mật khẩu và liên hệ hỗ trợ Whispering Woods ngay.',
    ),
  ],
  AUTH_VERIFY: (data) => {
    const value = (key: string) => String(data[key] ?? '');
    return [
      'Vui lòng mở liên kết dưới đây để xác thực email của bạn:',
      value('link'),
      'Nếu bạn không đăng ký tài khoản, hãy bỏ qua email này.',
    ];
  },
  AUTH_RESET: (data) => {
    const value = (key: string) => String(data[key] ?? '');
    return [
      'Vui lòng mở liên kết dưới đây để đặt lại mật khẩu. Liên kết có hiệu lực trong 15 phút:',
      value('link'),
      'Nếu bạn không yêu cầu đặt lại mật khẩu, hãy bỏ qua email này.',
    ];
  },
  ORDER_PAID: (data) => {
    const value = (key: string) => String(data[key] ?? '');
    const money = (key: string) =>
      `${new Intl.NumberFormat('vi-VN').format(Number(data[key] ?? 0))} VNĐ`;
    return [
      `Mã đơn: ${value('orderCode')}`,
      `Tiền hàng sau ưu đãi: ${money('finalAmount')}`,
      `Thực nhận: ${money(data.actualPaid === undefined ? 'finalAmount' : 'actualPaid')}`,
      `Sản phẩm:\n${value('items')}`,
      ...(data.expectedEtaText ? [`Dự kiến hàng về: ${value('expectedEtaText')}`] : []),
      value('shippingNote'),
      'Nhân viên CSKH sẽ liên hệ xác nhận đơn hàng trong thời gian sớm nhất.',
    ];
  },
  ORDER_SHIPPED: (data) => {
    const value = (key: string) => String(data[key] ?? '');
    return [
      `Mã đơn: ${value('orderCode')}`,
      ...(data.trackingCode
        ? [`Mã vận đơn: ${value('trackingCode')}`, `Tra cứu hành trình: ${value('trackingUrl')}`]
        : ['Đơn hàng đã được bàn giao để giao hỏa tốc.']),
    ];
  },
  ORDER_ETA_DELAYED: (data) => {
    const value = (key: string) => String(data[key] ?? '');
    return [
      `Mã đơn: ${value('orderCode')}`,
      `ETA trước đó: ${value('oldEta') || 'Chưa xác định'}`,
      `ETA mới: ${value('expectedEtaText')}`,
      `Lý do: ${value('reason')}`,
      'Bạn có thể gửi Ticket hoặc nhắn Live Chat để được hỗ trợ.',
    ];
  },
  TICKET_REPLIED: (data) => {
    const value = (key: string) => String(data[key] ?? '');
    return [
      `Mã Ticket: ${value('ticketCode')}`,
      ...(data.orderCode ? [`Mã đơn: ${value('orderCode')}`] : []),
      `Phản hồi của shop:\n${value('message')}`,
      `Xem đơn và phản hồi: ${env.CORS_ORIGIN.split(',')[0]!.trim()}/tra-cuu-don`,
    ];
  },
  BACK_IN_STOCK: (data) => {
    const value = (key: string) => String(data[key] ?? '');
    return [
      `Bộ bài: ${value('productTitle')} — ${value('variantName')}`,
      'Phiên bản bạn đăng ký nhận thông báo hiện đã có sẵn hàng tại Whispering Woods.',
      `Xem chi tiết & đặt ngay: ${value('link')}`,
    ];
  },
};

export function emailText(
  template: EmailTemplate,
  data: Record<string, string | number | null | undefined>,
) {
  const lines = emailTemplateBuilders[template](data);
  return `${titles[template]}\n\n${lines.filter(Boolean).join('\n\n')}\n\nWhispering Woods`;
}
function sanitizeProviderReason(message: unknown): string {
  if (typeof message !== 'string') return '';
  return message
    .replace(/[^\s@<>()[\],;:"']+@[^\s@<>()[\],;:"']+\.[^\s@<>()[\],;:"']+/g, '[redacted-email]')
    .replace(/[\r\n]+/g, ' ')
    .trim()
    .slice(0, 240);
}

async function deliverEmail(
  template: EmailTemplate,
  to: string,
  data: Record<string, string | number | null | undefined>,
) {
  if (template === 'BACK_IN_STOCK') {
    const day = new Intl.DateTimeFormat('en-CA', {
      timeZone: 'Asia/Ho_Chi_Minh',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
    }).format(new Date());
    const claimed = await prisma.$queryRaw<{ count: number }[]>`
      INSERT INTO "EmailDailyQuota" (day, count) SELECT ${day}, 1 WHERE ${env.BACK_IN_STOCK_DAILY_LIMIT} > 0
      ON CONFLICT (day) DO UPDATE SET count = "EmailDailyQuota".count + 1
      WHERE "EmailDailyQuota".count < ${env.BACK_IN_STOCK_DAILY_LIMIT} RETURNING count`;
    if (!claimed.length)
      throw new AppError(
        429,
        'BACK_IN_STOCK_DAILY_LIMIT',
        'Đã đạt hạn mức thông báo hàng về trong ngày.',
      );
  }
  if (!env.RESEND_API_KEY) {
    if (env.NODE_ENV === 'production')
      throw new AppError(503, 'EMAIL_NOT_CONFIGURED', 'Email chưa được cấu hình.');
    if (env.NODE_ENV !== 'test') console.info(JSON.stringify({ event: 'email_skipped', template }));
    return;
  }
  let response: Response;
  try {
    response = await fetch('https://api.resend.com/emails', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${env.RESEND_API_KEY}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        from: env.RESEND_FROM_EMAIL,
        to,
        subject: `${String(data.title ?? titles[template])} — Whispering Woods`,
        html: emailHtml(template, data),
        text: emailText(template, data),
      }),
      signal: AbortSignal.timeout(10000),
    });
  } catch (err) {
    const code = err instanceof Error && err.name === 'TimeoutError' ? 'TIMEOUT' : 'NETWORK_ERROR';
    logger.error('email_delivery_failed', {
      statusCode: 0,
      errorCode: code,
      cause: template,
    });
    throw new AppError(502, 'EMAIL_DELIVERY_FAILED', 'Không gửi được email. Vui lòng thử lại.');
  }
  if (!response.ok) {
    const payload = (await response.json().catch(() => null)) as {
      name?: unknown;
      message?: unknown;
    } | null;
    const errorCode =
      typeof payload?.name === 'string' && payload.name.trim()
        ? payload.name.trim().slice(0, 64)
        : `HTTP_${response.status}`;
    const reason = sanitizeProviderReason(payload?.message);
    logger.error('email_delivery_failed', {
      statusCode: response.status,
      errorCode,
      cause: reason ? `${template}: ${reason}` : template,
    });
    throw new AppError(502, 'EMAIL_DELIVERY_FAILED', 'Không gửi được email. Vui lòng thử lại.');
  }
}

export const resendEmailProvider: EmailProvider = { send: deliverEmail };
export const sendEmail: EmailProvider['send'] = (...args) => resendEmailProvider.send(...args);
