import { addProcessor, hookAfter } from './core.js';
import { isValidNationalNumber, isTruthyFlag } from './lib/nationalNumber.js';
import {
  addAdminPayerNationalNumberField,
  saveAdminPayerNationalNumber
} from './services/adminOrderPayerNationalNumber.js';
import { copyPayerNationalNumbers } from './services/payerNationalNumber.js';
import { moveFiscalDataOnMerge } from './services/participantMerge.js';

interface ParticipantData {
  national_number?: string;
  national_number_not_applicable?: boolean | number | string;
  [key: string]: any;
}

function validateNationalNumber(data: ParticipantData): ParticipantData {
  if (isTruthyFlag(data.national_number_not_applicable)) {
    return data;
  }
  if (!isValidNationalNumber(data.national_number)) {
    throw new Error(
      'National number is invalid. Check the number, or tick "Not applicable" for non-Belgian participants.'
    );
  }
  return data;
}

// A fiscal attest is only possible for products that manage registrations:
// when a product is saved with registrations off, it's never eligible. (The
// admin form already disables the choice; this also covers the API and the
// importer.)
function enforceFiscalAttestNeedsRegistrations(data: Record<string, any>): Record<string, any> {
  const registrations = data.manage_registrations;
  if (registrations !== undefined && !isTruthyFlag(registrations) && registrations !== 'true') {
    return { ...data, fiscal_attest_eligible: 0 };
  }
  return data;
}

// The child's national number as a participant field (#225, ADR-0009): one
// definition, stored in its own participant column. Until the plugin draws its
// own input (#226), core shows a generic text input for it. The payer's
// national number is a checkout field (PayerNationalNumber on the payment
// step), no longer a participant field.
const NATIONAL_NUMBER_FIELD = {
  code: 'national_number',
  label: 'Rijksregisternummer kind',
  type: 'text',
  placeholder: 'YY.MM.DD-XXX.XX',
  column: 'national_number',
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

function addNationalNumberField(fields: any[]): any[] {
  return fields.some((f) => f.code === NATIONAL_NUMBER_FIELD.code) ? fields : [...fields, NATIONAL_NUMBER_FIELD];
}

export default async (): Promise<void> => {
  addProcessor('participantDataBeforeCreate', validateNationalNumber, 20);
  addProcessor('participantDataBeforeUpdate', validateNationalNumber, 20);
  addProcessor('productDataBeforeCreate', enforceFiscalAttestNeedsRegistrations, 20);
  addProcessor('productDataBeforeUpdate', enforceFiscalAttestNeedsRegistrations, 20);

  // The child's national number is a participant field (Not asked, Optional
  // or Required in Camp settings); the payer's is a checkout field.
  addProcessor('participantFields', addNationalNumberField, 20);
  hookAfter('saveOrderItems', copyPayerNationalNumbers, 20);

  // Admin orders (core ADR-0010): the payer's national number is a checkout
  // field of a new order, saved on the admin cart like at checkout.
  addProcessor('adminOrderCheckoutFields', addAdminPayerNationalNumberField, 20);
  hookAfter('saveAdminOrderCheckoutFields', saveAdminPayerNationalNumber, 20);

  // Merge tool (camp module): keep attests and the national number with the
  // participant that's kept. Runs inside the merge transaction.
  addProcessor('participantMergeBeforeDelete', moveFiscalDataOnMerge, 20);
};
