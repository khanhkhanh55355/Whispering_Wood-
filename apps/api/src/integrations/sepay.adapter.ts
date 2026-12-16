import type { PaymentGateway } from './ports';
import { timingSafeEqual } from 'node:crypto';
import { env } from '../config/env';
import { AppError } from '../lib/errors';
import type { SepayPayload } from '../validators/orders.schema';

function verifySepayAuthorizationImpl(authorization: string | undefined) {
  const expected = Buffer.from(`Apikey ${env.SEPAY_WEBHOOK_SECRET}`);
  const actual = Buffer.from(authorization ?? '');
  if (
    !env.SEPAY_WEBHOOK_SECRET ||
    actual.length !== expected.length ||
    !timingSafeEqual(actual, expected)
  )
    throw new AppError(401, 'SEPAY_UNAUTHORIZED', 'Webhook không được xác thực.');
}
function sepayQrUrlImpl(orderCode: string, amount: number) {
  const query = new URLSearchParams({
    bank: env.SEPAY_BANK_CODE,
    acc: env.SEPAY_ACCOUNT_NUMBER,
    amount: String(amount),
    des: orderCode,
  });
  return `https://qr.sepay.vn/img?${query}`;
}
function normalizeSepayImpl(payload: SepayPayload) {
  const paidAt = new Date(`${payload.transactionDate.replace(' ', 'T')}+07:00`);
  if (Number.isNaN(paidAt.getTime()))
    throw new AppError(400, 'VALIDATION_ERROR', 'Thời gian giao dịch không hợp lệ.');
  return {
    sepayTxId: String(payload.id),
    amount: payload.transferAmount,
    content: payload.content,
    bankCode: payload.gateway,
    paidAt,
  };
}

export const sepayGateway = {
  verifyWebhook: verifySepayAuthorizationImpl,
  buildQrUrl: sepayQrUrlImpl,
  normalizeWebhook: normalizeSepayImpl,
} satisfies PaymentGateway;
export const verifySepayAuthorization: typeof verifySepayAuthorizationImpl = (...args) =>
  sepayGateway.verifyWebhook(...args);
export const sepayQrUrl: typeof sepayQrUrlImpl = (...args) => sepayGateway.buildQrUrl(...args);
export const normalizeSepay: typeof normalizeSepayImpl = (...args) =>
  sepayGateway.normalizeWebhook(...args);
