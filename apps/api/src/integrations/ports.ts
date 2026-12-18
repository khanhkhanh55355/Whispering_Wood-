import type { SepayPayload } from '../validators/orders.schema';
export type EmailTemplate =
  | 'AUTH_VERIFY'
  | 'AUTH_RESET'
  | 'SECURITY_ALERT'
  | 'ORDER_PAID'
  | 'ORDER_SHIPPED'
  | 'ORDER_ETA_DELAYED'
  | 'TICKET_REPLIED'
  | 'BACK_IN_STOCK';
export type EmailData = Record<string, string | number | null | undefined>;
export interface PaymentGateway {
  verifyWebhook(authorization: string | undefined): void;
  buildQrUrl(orderCode: string, amount: number): string;
  normalizeWebhook(payload: SepayPayload): {
    sepayTxId: string;
    amount: number;
    content: string;
    bankCode: string;
    paidAt: Date;
  };
}
export interface ShippingProvider {
  buildTrackingUrl(trackingCode: string): string;
}
export interface EmailProvider {
  send(template: EmailTemplate, to: string, data: EmailData): Promise<void>;
}
export interface MediaSignature {
  uploadUrl: string;
  resourceType: string;
  cloudName: string;
  apiKey: string;
  params: {
    folder: string;
    public_id: string;
    overwrite: boolean;
    allowed_formats: string;
    timestamp: number;
    tags?: string;
    upload_preset?: string;
  };
  signature: string;
  expiresAt: string;
  declaredSizeBytes: number;
}
export interface MediaSigner {
  signUpload(folder: string, mimeType: string, declaredSizeBytes: number): MediaSignature;
}
