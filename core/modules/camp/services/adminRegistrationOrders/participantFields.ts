import type { PoolClient } from '@evershop/postgres-query-builder';
import type { AskedParticipantField } from '../../../../types/checkout.js';
import type { ParticipantFieldTarget } from '../participantFields/definitions.js';
import {
  collectAnswers,
  fieldsToAsk,
  getParticipantFieldDefinitions,
  registrationFieldsToAsk
} from '../participantFields/fieldService.js';
import { readParticipantAnswers, readStoredAnswers } from '../participantFields/storage.js';
import { loadFieldTarget } from '../participantFields/target.js';
import { AdminRegistrationOrderError } from './errors.js';

// The participant fields the admin wizard asks (#227 on top of #225,
// ADR-0009): the same fields as the storefront asks for this variant, in the
// same order and checked the same way, through the participant field
// service. In the admin nothing is required: "Required" applies to parents
// only (ADR-0009).

export interface AdminParticipantField extends AskedParticipantField {
  /** Prefilled from the participant's stored answers (dates YYYY-MM-DD) */
  value: string;
}

async function targetFor(
  connection: PoolClient,
  productId: number | null | undefined,
  variantId: number | null | undefined
): Promise<ParticipantFieldTarget | null> {
  if (!productId && !variantId) {
    return null;
  }
  return loadFieldTarget(connection, { productId, variantId });
}

/**
 * The participant fields for a registration on this variant, prefilled from
 * the participant's stored answers, as shown (a hidden answer masked).
 * Required is never enforced here.
 */
export async function getAdminParticipantFields(
  connection: PoolClient,
  participant: Record<string, unknown>,
  variant: { product_id?: number | null; product_variant_id?: number | null } | null
): Promise<AdminParticipantField[]> {
  const target = await targetFor(connection, variant?.product_id, variant?.product_variant_id);
  const answers = readParticipantAnswers(participant, await getParticipantFieldDefinitions());
  return (await fieldsToAsk(target)).map((field) => ({
    ...field,
    required: false,
    value: answers[field.code] ?? ''
  }));
}

/**
 * The registration fields for a new registration (GLOSSARY.md): always empty,
 * also when the participant was registered before. Never required here.
 */
export async function getAdminRegistrationFields(connection: PoolClient): Promise<AdminParticipantField[]> {
  return (await registrationFieldsToAsk(connection)).map((field) => ({ ...field, required: false, value: '' }));
}

/**
 * The answers to store on the registration: the participant and registration fields asked for this
 * variant that were filled in, checked and normalised as at checkout (a date
 * typed as DD-MM-YYYY becomes YYYY-MM-DD). Nothing is required in the admin.
 * A hidden answer (prefilled as shown) left as it was keeps the
 * participant's stored answer.
 */
export async function collectAdminParticipantAnswers(
  connection: PoolClient,
  values: Record<string, unknown> | null | undefined,
  variant: { product_id: number; product_variant_id: number },
  participant?: Record<string, unknown> | null
): Promise<Record<string, string>> {
  const target = await targetFor(connection, variant.product_id, variant.product_variant_id);
  const kept = participant ? readStoredAnswers(participant, await getParticipantFieldDefinitions()) : null;
  try {
    return await collectAnswers(values ?? {}, target, { enforceRequired: false, kept, connection });
  } catch (e) {
    // An invalid answer (e.g. "Date of Birth: enter a valid date")
    throw new AdminRegistrationOrderError('INVALID_INPUT', (e as Error).message);
  }
}
