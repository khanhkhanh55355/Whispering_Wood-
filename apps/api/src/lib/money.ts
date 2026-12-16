import { AppError } from './errors';

export const MAX_VND = 2147483647;
export function money(value: number | bigint): number {
  if ((typeof value === 'number' && !Number.isSafeInteger(value)) || value < 0 || value > MAX_VND) {
    throw new AppError(400, 'MONEY_OUT_OF_RANGE', 'Số tiền vượt giới hạn VNĐ.');
  }
  return Number(value);
}
export const sumMoney = (values: number[]) =>
  money(values.reduce((sum, value) => sum + BigInt(value), 0n));
export const multiplyMoney = (amount: number, quantity: number) =>
  money(BigInt(amount) * BigInt(quantity));
export const percentMoney = (amount: number, percent: number) =>
  money((BigInt(amount) * BigInt(percent)) / 100n);
export const earnedPoints = (amount: number) => Math.floor(money(amount) / 1000);
export const proportionalPoints = (points: number, numerator: number, denominator: number) =>
  money((BigInt(points) * BigInt(numerator)) / BigInt(denominator));
