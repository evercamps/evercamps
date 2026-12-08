import { isTruthyFlag, isValidNationalNumber } from '../lib/nationalNumber.js';

// The child's national number as a participant field (#225, ADR-0009): one
// definition, stored in its own participant column. Until the plugin draws its
// own input (#226), core shows a generic text input for it. The payer's
// national number is a checkout field (PayerNationalNumber on the payment
// step), no longer a participant field.
export const NATIONAL_NUMBER_FIELD = {
  code: 'national_number',
  label: 'Rijksregisternummer kind',
  type: 'text',
  placeholder: 'YY.MM.DD-XXX.XX',
  column: 'national_number',
  // Sensitive field (core GLOSSARY.md): too private to leave the shop, so
  // never offered in, or accepted by, the registrations export (#228).
  sensitive: true,
  // Checks and normalises (digits only) this field's value. With "Not
  // applicable" ticked (admin participant page) no number is kept.
  validate: (
    value: string,
    context: { label?: string; values?: Record<string, unknown> } = {}
  ): string => {
    if (isTruthyFlag(context.values?.national_number_not_applicable)) {
      return '';
    }
    if (!isValidNationalNumber(value)) {
      throw new Error(`${context.label ?? 'National number'}: this is not a valid Belgian national number`);
    }
    return String(value).replace(/\D/g, '');
  }
};
