// Keeps national numbers out of the logs (belgian-administration ADR-0012,
// #252). Two nets:
// - the value of any key whose name contains "national_number" or
//   "nationalNumber" (any case, nested too) is replaced;
// - in text, anything shaped like a national number (11 digits, bare or as
//   YY.MM.DD-XXX.CC) is replaced when its checksum is valid, so order ids and
//   phone numbers stay readable.
// The checksum is copied from the belgian-administration plugin
// (src/lib/nationalNumber.ts): core cannot import from a plugin.

export const REDACTED = '[redacted]';

const KEY_PATTERN = /national_?number/i;

// 11 digits, optionally with the usual separators (". - /" or spaces) between
// the groups, not part of a longer run of digits.
const NUMBER_PATTERN =
  /(?<!\d)\d{2}[.\-/ ]?\d{2}[.\-/ ]?\d{2}[.\-/ ]?\d{3}[.\-/ ]?\d{2}(?!\d)/g;

export function isNationalNumberKey(key) {
  return typeof key === 'string' && KEY_PATTERN.test(key);
}

function hasValidChecksum(digits) {
  const base = Number(digits.slice(0, 9));
  const check = Number(digits.slice(9));
  return 97 - (base % 97) === check || 97 - ((2000000000 + base) % 97) === check;
}

export function redactText(text) {
  if (typeof text !== 'string') {
    return text;
  }
  return text.replace(NUMBER_PATTERN, (match) =>
    hasValidChecksum(match.replace(/\D/g, '')) ? REDACTED : match
  );
}

/**
 * A copy of value with national numbers redacted: strings are scanned, keys
 * matching national_number / nationalNumber lose their value. An Error is
 * copied with its prototype, and its message and stack (not enumerable) are
 * scanned too.
 */
export function redactNationalNumbers(value, seen = new WeakMap()) {
  if (typeof value === 'string') {
    return redactText(value);
  }
  if (value === null || typeof value !== 'object') {
    return value;
  }
  if (seen.has(value)) {
    return seen.get(value);
  }
  if (Array.isArray(value)) {
    const copy = [];
    seen.set(value, copy);
    value.forEach((item) => copy.push(redactNationalNumbers(item, seen)));
    return copy;
  }
  const copy = value instanceof Error ? Object.create(Object.getPrototypeOf(value)) : {};
  seen.set(value, copy);
  const keys = value instanceof Error
    ? new Set(['message', 'stack', ...Object.keys(value)])
    : Object.keys(value);
  for (const key of keys) {
    copy[key] = isNationalNumberKey(key)
      ? REDACTED
      : redactNationalNumbers(value[key], seen);
  }
  return copy;
}

/**
 * Redacts a winston info object in place: winston keeps level and the final
 * message under Symbol keys, which a copy would lose. message and stack are
 * not enumerable on an Error, so they are named.
 */
export function redactLogInfo(info) {
  const keys = new Set(['message', 'stack', ...Object.keys(info)]);
  for (const key of keys) {
    if (!(key in info)) continue;
    info[key] = isNationalNumberKey(key)
      ? REDACTED
      : redactNationalNumbers(info[key]);
  }
  return info;
}
