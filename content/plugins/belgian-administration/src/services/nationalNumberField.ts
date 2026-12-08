import {
  NATIONAL_NUMBER_PLACEHOLDER,
  checkNationalNumber,
  isTruthyFlag,
  type NationalNumberProblem
} from '../lib/nationalNumber.js';
import {
  isSealedNationalNumber,
  openNationalNumber,
  sealNationalNumber,
  showNationalNumber
} from '../lib/nationalNumberStore.js';

// The child's national number as a participant field (#226, ADR-0009): one
// definition, drawn by this plugin (core only places the slot
// participantField_national_number, filled by NationalNumberSlot), stored in
// the participant's own column. Never required (#247): the organiser chooses
// Not asked or Optional, and a child without a Belgian national number just
// leaves it empty. Only asked for camps eligible for a fiscal attest. The
// payer's national number is a checkout field (PayerNationalNumber), not a
// participant field. No core imports here, so it can be unit tested.

export const NATIONAL_NUMBER_FIELD_CODE = 'national_number';

type Translate = (text: string, values?: Record<string, string>) => string;

function interpolate(text: string, values: Record<string, string> = {}): string {
  return text.replace(/\${(.*?)}/g, (match, key) => values[key.trim()] ?? match);
}

/**
 * What is wrong with a typed number, for the person who typed it. Never
 * repeats the number itself (ADR-0012). The English texts are translation
 * keys, the same as the shared input uses.
 */
export function nationalNumberProblemMessage(
  problem: NationalNumberProblem,
  digitCount: number,
  translate: Translate = interpolate
): string {
  switch (problem) {
    case 'empty':
      return translate('Enter the national number.');
    case 'incomplete':
    case 'too_long':
      return translate('A national number has 11 digits. You entered ${count}.', { count: String(digitCount) });
    default:
      return translate('This national number is not correct. Check for a typo.');
  }
}

/**
 * The number as stored: 11 digits. Throws the reason for the person who
 * typed it when it is not a valid national number.
 */
export function normaliseValidNationalNumber(raw: unknown, translate: Translate = interpolate): string {
  const check = checkNationalNumber(raw);
  if (!check.ok) {
    throw new Error(nationalNumberProblemMessage(check.problem!, check.digits.length, translate));
  }
  return check.digits;
}

/**
 * Asked only for camps eligible for a fiscal attest. Without a camp (admin
 * participant page, account page) it can apply to some camp, so it is asked.
 */
export function isAskedForTarget(target: { product?: Record<string, any> | null } | null): boolean {
  if (!target) {
    return true;
  }
  const flag = target.product?.fiscal_attest_eligible ?? target.product?.fiscalAttestEligible;
  return isTruthyFlag(flag);
}

export function createNationalNumberField(translate: Translate = interpolate) {
  return {
    code: NATIONAL_NUMBER_FIELD_CODE,
    label: 'Rijksregisternummer kind',
    type: 'text' as const,
    placeholder: NATIONAL_NUMBER_PLACEHOLDER,
    column: 'national_number',
    drawnByPlugin: true,
    // Sensitive participant field (GLOSSARY.md, #228): never offered in an
    // export. Core's definition type gets this flag in #228; until then it is
    // an extra property core ignores.
    sensitive: true,
    neverRequired: true,
    condition: isAskedForTarget,
    // Core calls this for a non-empty value only: empty is always fine. An
    // already encrypted value (participant data a processor encrypted) is
    // checked as the digits it holds.
    validate: (value: string, context: { label?: string } = {}): string => {
      try {
        return normaliseValidNationalNumber(isSealedNationalNumber(value) ? openNationalNumber(value) : value, translate);
      } catch (e) {
        throw new Error(`${context.label ?? translate('National number')}: ${(e as Error).message}`);
      }
    },
    // Kept encrypted wherever core keeps it (cart, participant; #248), and
    // only ever shown masked (#249): a hidden field, so an empty value keeps
    // the saved number and the clear flag removes it.
    encode: (digits: string): string => sealNationalNumber(digits) ?? '',
    display: (stored: string): string => showNationalNumber(stored) ?? ''
  };
}
