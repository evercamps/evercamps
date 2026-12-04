// Dates typed as text (DD-MM-YYYY, the Belgian order) and stored as
// YYYY-MM-DD. Shared by the browser input and the server check, so both
// accept the same text.

const ISO = /^(\d{4})-(\d{1,2})-(\d{1,2})$/;
const DAY_FIRST = /^(\d{1,2})[-/.](\d{1,2})[-/.](\d{4})$/;

const MIN_YEAR = 1900;
const MAX_YEAR = 2199;

const pad = (n: number) => String(n).padStart(2, '0');

function toIso(year: number, month: number, day: number): string | null {
  if (year < MIN_YEAR || year > MAX_YEAR) return null;
  const date = new Date(Date.UTC(year, month - 1, day));
  if (date.getUTCFullYear() !== year || date.getUTCMonth() !== month - 1 || date.getUTCDate() !== day) {
    return null;
  }
  return `${year}-${pad(month)}-${pad(day)}`;
}

/**
 * The date as YYYY-MM-DD, from DD-MM-YYYY (also with / or . and one-digit
 * day or month) or YYYY-MM-DD. null when it isn't a real date.
 */
export function parseDateText(text: string): string | null {
  const trimmed = String(text ?? '').trim();
  const iso = ISO.exec(trimmed);
  if (iso) return toIso(Number(iso[1]), Number(iso[2]), Number(iso[3]));
  const dayFirst = DAY_FIRST.exec(trimmed);
  if (dayFirst) return toIso(Number(dayFirst[3]), Number(dayFirst[2]), Number(dayFirst[1]));
  return null;
}

/** A stored YYYY-MM-DD date as DD-MM-YYYY; any other text unchanged. */
export function formatDateText(value: string): string {
  const iso = ISO.exec(String(value ?? '').trim());
  return iso ? `${pad(Number(iso[3]))}-${pad(Number(iso[2]))}-${iso[1]}` : String(value ?? '');
}

/**
 * What the parent typed, shaped as DD-MM-YYYY while they type: digits only,
 * dashes inserted. A one-digit day or month followed by a separator is
 * padded (1/4/2016 → 01-04-2016); a pasted YYYY-MM-DD is turned around.
 */
export function maskDateText(typed: string): string {
  const raw = String(typed ?? '');
  if (/^\s*\d{4}-\d{1,2}-\d{1,2}\s*$/.test(raw)) {
    return formatDateText(raw);
  }
  const parts = raw.split(/[^0-9]+/);
  let digits = '';
  parts.forEach((part, index) => {
    const followedBySeparator = index < parts.length - 1;
    digits += followedBySeparator && part.length === 1 && digits.length < 4 ? `0${part}` : part;
  });
  digits = digits.slice(0, 8);
  let masked = digits.slice(0, 2);
  if (digits.length > 2) masked += `-${digits.slice(2, 4)}`;
  if (digits.length > 4) masked += `-${digits.slice(4)}`;
  // Keep a dash the parent typed after a complete day or month
  if (/[^0-9]$/.test(raw) && (digits.length === 2 || digits.length === 4)) masked += '-';
  return masked;
}

/** Today as YYYY-MM-DD, in local time. */
export function todayIso(): string {
  const now = new Date();
  return `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`;
}
