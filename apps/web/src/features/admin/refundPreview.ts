import type { OrderFinance } from "@/types/orders.types";
/** Display only; the refund transaction remains authoritative if another operator changes it. */
export function refundPointsPreview(
  finalAmount: number,
  pointsUsed: number,
  finance: OrderFinance,
  amount: number,
) {
  if (
    finalAmount <= 0 ||
    !Number.isSafeInteger(amount) ||
    amount <= 0 ||
    amount > finance.refundableAmount
  )
    return null;
  const excess = Math.max(0, finance.actualPaid - finalAmount);
  const productRefund = Math.max(
    0,
    Math.min(finalAmount, finance.totalRefunded + amount - excess),
  );
  return Math.max(
    0,
    Number((BigInt(pointsUsed) * BigInt(productRefund)) / BigInt(finalAmount)) -
      finance.returnedPoints,
  );
}
