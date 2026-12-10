import { z } from 'zod';

/**
 * All monetary amounts in PHILPZO Commerce are stored as integer paise (₹1 = 100 paise).
 * Floating-point numbers must never be used for financial arithmetic.
 */
export const PaiseSchema = z.number().int().nonnegative();

export function assertIntegerPaise(value: number, label = 'amount'): number {
  if (!Number.isSafeInteger(value) || value < 0) {
    throw new RangeError(`${label} must be a non-negative safe integer in paise`);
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
