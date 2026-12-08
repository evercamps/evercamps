import { createCipheriv, createDecipheriv, randomBytes } from 'node:crypto';
import { hideNationalNumber, normaliseNationalNumber } from './nationalNumber.js';

export { hideNationalNumber };

// The national number store (#248, ADR-0012): the only code that turns a
// national number into a stored value and back. No core imports, so it can
// be unit tested.
//
// - Stored value: `nn:v<version>:<iv>:<tag>:<ciphertext>` (base64 parts),
//   AES-256-GCM with a random IV, so the same number encrypts differently
//   every time. Larger texts (the stored Belcotax XML) use the same keys with
//   the prefix `nt`. The prefix is also the authenticated data, so a text
//   can't be opened as a national number or the other way round.
// - Keys come only from the environment (.env), never from the database:
//     NATIONAL_NUMBER_KEY_CURRENT=<version>
//     NATIONAL_NUMBER_KEY_<version>=<32 bytes, base64>
//   Older versions stay set so their values keep opening; a value moves to
//   the current key whenever it is written again. Generate a key with
//     node -e "console.log(require('crypto').randomBytes(32).toString('base64'))"
// - Never repeats a number or a key in an error message.

const ALGORITHM = 'aes-256-gcm';
const NUMBER_PREFIX = 'nn';
const TEXT_PREFIX = 'nt';
const IV_BYTES = 12;
const KEY_BYTES = 32;
const VERSION_PATTERN = /^[A-Za-z0-9]+$/;
const ENV_CURRENT = 'NATIONAL_NUMBER_KEY_CURRENT';
const ENV_KEY_PREFIX = 'NATIONAL_NUMBER_KEY_';

export interface NationalNumberKeys {
  current: string;
  keys: Map<string, Buffer>;
}

export class NationalNumberKeyError extends Error {
  constructor(message: string) {
    super(`National number encryption: ${message}`);
    this.name = 'NationalNumberKeyError';
  }
}

function decodeKey(version: string, raw: string): Buffer {
  const text = raw.trim();
  const key = Buffer.from(text, 'base64');
  // Buffer.from ignores characters that aren't base64; compare to be sure
  // the whole value was a key
  if (key.length !== KEY_BYTES || key.toString('base64').replace(/=+$/, '') !== text.replace(/=+$/, '')) {
    throw new NationalNumberKeyError(
      `${ENV_KEY_PREFIX}${version} must be ${KEY_BYTES} bytes in base64 (44 characters).`
    );
  }
  return key;
}

/**
 * Reads the keys from the environment. Throws a clear error when the current
 * version or its key is missing or malformed.
 */
export function keysFromEnv(env: Record<string, string | undefined> = process.env): NationalNumberKeys {
  const current = String(env[ENV_CURRENT] ?? '').trim();
  if (current === '') {
    throw new NationalNumberKeyError(
      `${ENV_CURRENT} is not set. Add it and ${ENV_KEY_PREFIX}<version> to .env (see the belgian-administration README).`
    );
  }
  if (!VERSION_PATTERN.test(current)) {
    throw new NationalNumberKeyError(`${ENV_CURRENT} must be letters and digits only.`);
  }
  const keys = new Map<string, Buffer>();
  for (const [name, value] of Object.entries(env)) {
    if (!name.startsWith(ENV_KEY_PREFIX) || name === ENV_CURRENT || value === undefined) {
      continue;
    }
    const version = name.slice(ENV_KEY_PREFIX.length);
    if (!VERSION_PATTERN.test(version)) {
      continue;
    }
    keys.set(version, decodeKey(version, value));
  }
  if (!keys.has(current)) {
    throw new NationalNumberKeyError(`${ENV_KEY_PREFIX}${current} is not set, but ${ENV_CURRENT} names it.`);
  }
  return { current, keys };
}

let configured: NationalNumberKeys | null = null;

/** Sets the keys to use (bootstrap: from the environment; tests: their own). */
export function configureNationalNumberKeys(keys: NationalNumberKeys | null): void {
  configured = keys;
}

function activeKeys(): NationalNumberKeys {
  if (!configured) {
    configured = keysFromEnv();
  }
  return configured;
}

function seal(prefix: string, plain: string): string {
  const { current, keys } = activeKeys();
  const iv = randomBytes(IV_BYTES);
  const cipher = createCipheriv(ALGORITHM, keys.get(current)!, iv);
  cipher.setAAD(Buffer.from(prefix));
  const ciphertext = Buffer.concat([cipher.update(plain, 'utf8'), cipher.final()]);
  return [prefix, `v${current}`, iv.toString('base64'), cipher.getAuthTag().toString('base64'), ciphertext.toString('base64')].join(':');
}

function open(prefix: string, stored: string, what: string): string {
  const parts = stored.split(':');
  if (parts.length !== 5 || parts[0] !== prefix || !parts[1].startsWith('v')) {
    throw new NationalNumberKeyError(`a stored ${what} is not encrypted, or is damaged.`);
  }
  const version = parts[1].slice(1);
  const key = activeKeys().keys.get(version);
  if (!key) {
    throw new NationalNumberKeyError(
      `a stored ${what} was encrypted with key version ${version}, but ${ENV_KEY_PREFIX}${version} is not set.`
    );
  }
  try {
    const decipher = createDecipheriv(ALGORITHM, key, Buffer.from(parts[2], 'base64'));
    decipher.setAAD(Buffer.from(prefix));
    decipher.setAuthTag(Buffer.from(parts[3], 'base64'));
    return Buffer.concat([decipher.update(Buffer.from(parts[4], 'base64')), decipher.final()]).toString('utf8');
  } catch {
    throw new NationalNumberKeyError(
      `a stored ${what} can't be decrypted with ${ENV_KEY_PREFIX}${version}: the key is wrong or the value is damaged.`
    );
  }
}

/** Whether a stored value is an encrypted national number. */
export function isSealedNationalNumber(stored: unknown): boolean {
  return typeof stored === 'string' && stored.startsWith(`${NUMBER_PREFIX}:`);
}

/**
 * The value to store for a national number: its digits encrypted, or null
 * when there are none. Formatted input stores the same digits. An already
 * encrypted value is kept as it is (copied from another row).
 */
export function sealNationalNumber(value: unknown): string | null {
  if (isSealedNationalNumber(value)) {
    return value as string;
  }
  const digits = normaliseNationalNumber(value);
  return digits === '' ? null : seal(NUMBER_PREFIX, digits);
}

/** The digits of a stored national number ('' when there is none). */
export function openNationalNumber(stored: unknown): string {
  if (stored === null || stored === undefined || stored === '') {
    return '';
  }
  return open(NUMBER_PREFIX, String(stored), 'national number');
}

/** The digits of a stored national number, or null when there is none. */
export function readNationalNumber(stored: unknown): string | null {
  return openNationalNumber(stored) || null;
}


/**
 * What any screen or API gets of a stored national number (#249,
 * ADR-0012): `85.07.30-***.**`, or null when there is none. Only the attest
 * PDFs and the Belcotax XML open the full number.
 */
export function showNationalNumber(stored: unknown): string | null {
  return hideNationalNumber(openNationalNumber(stored)) || null;
}

/** Whether a posted value is a shown (masked) number sent back, not a typed one. */
export function isShownNationalNumber(value: unknown): boolean {
  return typeof value === 'string' && value.includes('*');
}

export type NationalNumberEdit = { action: 'keep' } | { action: 'clear' } | { action: 'set'; value: string };

/**
 * What a posted national number does to the saved one (#249): the shown
 * (masked) number sent back, or no value posted, keeps it; empty removes
 * it; anything else replaces it (to be checked by the caller).
 */
export function nationalNumberEdit(value: unknown): NationalNumberEdit {
  if (value === undefined || value === null || isShownNationalNumber(value)) {
    return { action: 'keep' };
  }
  if (String(value).trim() === '') {
    return { action: 'clear' };
  }
  return { action: 'set', value: String(value) };
}

/** A text that contains national numbers (the Belcotax XML), encrypted. */
export function sealText(text: string | null | undefined): string | null {
  return text === null || text === undefined || text === '' ? null : seal(TEXT_PREFIX, text);
}

export function openText(stored: string | null | undefined): string | null {
  return stored === null || stored === undefined || stored === '' ? null : open(TEXT_PREFIX, stored, 'text');
}
