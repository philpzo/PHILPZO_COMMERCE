import { z } from 'zod';

/**
 * All monetary amounts in PHILPZO Commerce are stored as integer paise (₹1 = 100 paise).
 * Floating-point numbers must never be used for financial arithmetic.
 * PostgreSQL INTEGER max is 2,147,483,647 (≈ ₹21,474,836.47).
 * Use safe integer bounds for JavaScript/TypeScript interoperability.
 */
const MAX_SAFE_INTEGER_PAISE = 9_007_199_254_740_991; // Number.MAX_SAFE_INTEGER
const MAX_POSTGRES_INTEGER_PAISE = 2_147_483_647; // PostgreSQL INT4 max

export const PaiseSchema = z.number().int().nonnegative().max(MAX_POSTGRES_INTEGER_PAISE);

export function assertIntegerPaise(value: number, label = 'amount'): number {
  if (!Number.isSafeInteger(value) || value < 0 || value > MAX_POSTGRES_INTEGER_PAISE) {
    throw new RangeError(
      `${label} must be a non-negative safe integer in paise (max ${MAX_POSTGRES_INTEGER_PAISE.toLocaleString()})`,
    );
  }
  return value;
}

/**
 * Formats integer paise to INR string strictly for UI display.
 * Uses integer division & remainder (no floating-point division).
 */
export function formatPaiseToInr(paise: number): string {
  const negative = paise < 0;
  const abs = Math.abs(Math.trunc(paise));
  const rupees = Math.floor(abs / 100);
  const rem = abs % 100;
  const formattedRupees = rupees.toLocaleString('en-IN');
  const remStr = String(rem).padStart(2, '0');
  return `${negative ? '-' : ''}₹${formattedRupees}.${remStr}`;
}
