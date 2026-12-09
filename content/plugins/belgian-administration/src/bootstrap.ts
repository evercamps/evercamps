import path from 'path';
import { fileURLToPath } from 'url';
import { addProcessor, hookAfter, registerJob, translate } from './core.js';
import { isTruthyFlag, normaliseNationalNumber } from './lib/nationalNumber.js';
import {
  configureNationalNumberKeys,
  isSealedNationalNumber,
  isShownNationalNumber,
  keysFromEnv,
  sealNationalNumber
} from './lib/nationalNumberStore.js';
import {
  addAdminPayerNationalNumberField,
  saveAdminPayerNationalNumber
} from './services/adminOrderPayerNationalNumber.js';
import { createNationalNumberField, normaliseValidNationalNumber } from './services/nationalNumberField.js';
import { copyPayerNationalNumbers } from './services/payerNationalNumber.js';
import { moveFiscalDataOnMerge } from './services/participantMerge.js';

// Any participant saved with a national number (admin, import, merge, also
// while the field is Not asked and so not checked by core) keeps it as 11
// digits, encrypted (#248), or is refused. Whether one is needed is up to the
// field's state in Camp settings, not checked here. The masked number sent
// back by a form (#249) is left for core, which keeps the saved one.
function normaliseParticipantNationalNumber(data: Record<string, any>): Record<string, any> {
  const raw = data?.national_number;
  if (
    raw === undefined ||
    raw === null ||
    isSealedNationalNumber(raw) ||
    isShownNationalNumber(raw) ||
    normaliseNationalNumber(raw) === ''
  ) {
    return data;
  }
  return { ...data, national_number: sealNationalNumber(normaliseValidNationalNumber(raw, translate)) };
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

// The child's national number as a participant field (#226, ADR-0009),
// drawn by this plugin. The payer's national number is a checkout field
// (PayerNationalNumber on the payment step), not a participant field.
function addNationalNumberField(fields: any[]): any[] {
  const field = createNationalNumberField(translate);
  return fields.some((f) => f.code === field.code) ? fields : [...fields, field];
}

export default async (context: { command?: string } = {}): Promise<void> => {
  // National numbers are only ever stored encrypted (#248, ADR-0012): without
  // a valid key in .env the shop doesn't start (web and cron process). The
  // image build (`npm run build`) loads bootstraps too, without the runtime
  // .env, so it is not checked there.
  if (context.command !== 'build') {
    configureNationalNumberKeys(keysFromEnv());
  }

  addProcessor('participantDataBeforeCreate', normaliseParticipantNationalNumber, 20);
  addProcessor('participantDataBeforeUpdate', normaliseParticipantNationalNumber, 20);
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

  // Weekly, Monday 03:00: clear national numbers of closed years and of
  // people without a recent camp (#251, ADR-0012).
  registerJob({
    name: 'clearNationalNumbers',
    schedule: '0 3 * * 1',
    resolve: path.resolve(path.dirname(fileURLToPath(import.meta.url)), 'jobs', 'clearNationalNumbers.js'),
    enabled: true
  });
};
