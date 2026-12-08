import { hideNationalNumber } from './nationalNumber.js';

// Admin API answers built from the full numbers the attests need (the
// fiscal attest preview and corrections, #249, ADR-0012): every
// `nationalNumber` in them, at any depth, is masked before it leaves the
// shop, and gets a `hasNationalNumber` next to it. No core imports, so it
// can be unit tested.

/** A copy of `value` with every `nationalNumber` (digits) masked. */
export function maskNationalNumbers<T>(value: T): T {
  if (Array.isArray(value)) {
    return value.map((item) => maskNationalNumbers(item)) as unknown as T;
  }
  if (value === null || typeof value !== 'object' || value instanceof Date) {
    return value;
  }
  const result: Record<string, unknown> = {};
  for (const [key, item] of Object.entries(value as Record<string, unknown>)) {
    if (key === 'nationalNumber') {
      const shown = typeof item === 'string' ? hideNationalNumber(item) : '';
      result.nationalNumber = shown || null;
      result.hasNationalNumber = shown !== '';
    } else {
      result[key] = maskNationalNumbers(item);
    }
  }
  return result as T;
}
