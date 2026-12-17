export interface ErrorDetail {
  field?: string;
  issue: string;
}

export class AppError extends Error {
  public pendingOrders?: {
    orderCode: string;
    finalAmount: number;
    expiresAt: string;
    itemCount: number;
  }[];
  public readonly statusCode: number;
  public readonly code: string;
  public readonly details?: ErrorDetail[];

  constructor(statusCode: number, code: string, message: string, details?: ErrorDetail[]) {
    super(message);
    this.statusCode = statusCode;
    this.code = code;
    this.details = details;
    Object.setPrototypeOf(this, new.target.prototype);
  }
}
