// Belgian national number (GLOSSARY.md: National number; known in Dutch as
// "rijksregisternummer", in French as "numéro de registre national"): the one
// place for normalising, masking, formatting and checking it (#226). Pure, no
// imports: used by the browser (the shared input), the server (field
// validation, APIs) and the WooCommerce import.
//
// 11 digits: YYMMDD (birth date) + a 3-digit sequence number + a 2-digit
// checksum. The checksum is 97 minus the remainder of the first 9 digits
// divided by 97; for people born from 2000 the same formula runs on the
// first 9 digits with a 2 in front (2000000000 added). Month or day 00 means
// the birth date is (partly) unknown, and BIS numbers (people not in the
// national register) add 20 or 40 to the month: both are valid, but have no
// birth date to compare.

export const NATIONAL_NUMBER_LENGTH = 11;
export const NATIONAL_NUMBER_PLACEHOLDER = 'YY.MM.DD-XXX.CC';

export type NationalNumberProblem = 'empty' | 'incomplete' | 'too_long' | 'checksum';

export interface NationalNumberCheck {
  ok: boolean;
  // The digits that were typed (all of them, also when too long)
  digits: string;
  problem: NationalNumberProblem | null;
  // Which checksum matched: born before 2000 or from 2000 (null when not ok)
  century: 1900 | 2000 | null;
  // YYYY-MM-DD; null when not ok, for month/day 00, a BIS number or an
  // impossible date
  birthDate: string | null;
}

/** Digits only: "85.07.30-033.28" and "85 07 30 033 28" give "85073003328". */
export function normaliseNationalNumber(raw: unknown): string {
  if (raw === null || raw === undefined || typeof raw === 'object') {
    return '';
  }
  return String(raw).replace(/\D/g, '');
}

/**
 * The mask YY.MM.DD-XXX.CC, filled in while typing: a separator appears as
 * soon as the next digit is typed (so backspace never gets stuck on one).
 * Only the first 11 digits are used; a 12th is ignored.
 */
export function maskNationalNumber(raw: unknown): string {
  const d = normaliseNationalNumber(raw).slice(0, NATIONAL_NUMBER_LENGTH);
  let masked = '';
  for (let i = 0; i < d.length; i += 1) {
    if (i === 2 || i === 4) masked += '.';
    else if (i === 6) masked += '-';
    else if (i === 9) masked += '.';
    masked += d[i];
  }
  return masked;
}

/** 85073003328 -> 85.07.30-033.28; anything that is not 11 digits is returned unchanged. */
export function formatNationalNumber(raw: unknown): string {
  const d = normaliseNationalNumber(raw);
  if (d.length !== NATIONAL_NUMBER_LENGTH) {
    return raw === null || raw === undefined ? '' : String(raw);
  }
  return maskNationalNumber(d);
}

function checksum(base: number): number {
  const remainder = base % 97;
  return 97 - remainder;
}

function pad(n: number): string {
  return String(n).padStart(2, '0');
}

function daysInMonth(year: number, month: number): number {
  return new Date(Date.UTC(year, month, 0)).getUTCDate();
}

function birthDateOf(digits: string, century: 1900 | 2000): string | null {
  const yy = Number(digits.slice(0, 2));
  const mm = Number(digits.slice(2, 4));
  const dd = Number(digits.slice(4, 6));
  // 00 = unknown; above 12 = a BIS number (or nonsense): no date to compare
  if (mm < 1 || mm > 12 || dd < 1) {
    return null;
  }
  const year = century + yy;
  if (dd > daysInMonth(year, mm)) {
    return null;
  }
  return `${year}-${pad(mm)}-${pad(dd)}`;
}

/** Checks a typed number and says why it is not valid. */
export function checkNationalNumber(raw: unknown): NationalNumberCheck {
  const digits = normaliseNationalNumber(raw);
  const fail = (problem: NationalNumberProblem): NationalNumberCheck => ({
    ok: false,
    digits,
    problem,
    century: null,
    birthDate: null
  });
  if (digits === '') return fail('empty');
  if (digits.length < NATIONAL_NUMBER_LENGTH) return fail('incomplete');
  if (digits.length > NATIONAL_NUMBER_LENGTH) return fail('too_long');
  const base = Number(digits.slice(0, 9));
  const check = Number(digits.slice(9, 11));
  let century: 1900 | 2000 | null = null;
  if (check === checksum(base)) {
    century = 1900;
  } else if (check === checksum(2000000000 + base)) {
    century = 2000;
  }
  if (century === null) return fail('checksum');
  return { ok: true, digits, problem: null, century, birthDate: birthDateOf(digits, century) };
}

export function isValidNationalNumber(raw: unknown): boolean {
  return checkNationalNumber(raw).ok;
}

export type BirthDateComparison =
  // The number's birth date is the given date
  | 'match'
  // Another date
  | 'mismatch'
  // Same YYMMDD, other century (e.g. 2016 typed as 1916)
  | 'other_century'
  // Nothing to compare: invalid number, no birth date in it (00, BIS), or no
  // (valid) birth date given
  | 'unknown';

/** A birth date typed as DD-MM-YYYY or stored as YYYY-MM-DD, as YYYY-MM-DD. */
function isoDate(value: unknown): string | null {
  const text = typeof value === 'string' ? value.trim() : '';
  let m = /^(\d{4})-(\d{1,2})-(\d{1,2})/.exec(text);
  if (m) {
    return `${m[1]}-${pad(Number(m[2]))}-${pad(Number(m[3]))}`;
  }
  m = /^(\d{1,2})[-/.](\d{1,2})[-/.](\d{4})$/.exec(text);
  if (m) {
    return `${m[3]}-${pad(Number(m[2]))}-${pad(Number(m[1]))}`;
  }
  return null;
}

/**
 * Compares the number with a birth date entered elsewhere. Only a warning
 * signal: parents mistype birth dates too, so a difference never blocks.
 */
export function compareWithBirthDate(raw: unknown, birthDate: unknown): BirthDateComparison {
  const check = checkNationalNumber(raw);
  const date = isoDate(birthDate);
  if (!check.ok || !check.birthDate || !date) {
    return 'unknown';
  }
  if (check.birthDate === date) {
    return 'match';
  }
  if (check.birthDate.slice(2) === date.slice(2)) {
    return 'other_century';
  }
  return 'mismatch';
}

/** `85.07.30-***.**`: the birth date part only, as every screen and
 * API shows a saved number (ADR-0012). '' when there is no number. */
export function hideNationalNumber(digits: unknown): string {
  const d = normaliseNationalNumber(digits);
  if (d === '') return '';
  if (d.length !== 11) return '***';
  return `${d.slice(0, 2)}.${d.slice(2, 4)}.${d.slice(4, 6)}-***.**`;
}

/** A posted yes/no flag: true, 1, '1', 'true', 'yes', 'on'. */
export function isTruthyFlag(value: unknown): boolean {
  if (value === true || value === 1) return true;
  if (typeof value !== 'string') return false;
  return ['1', 'true', 'yes', 'on'].includes(value.trim().toLowerCase());
}
