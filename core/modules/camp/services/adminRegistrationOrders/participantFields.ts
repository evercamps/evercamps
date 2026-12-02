import { getValue } from '../../../../lib/util/registry.js';
import {
  getAvailableParticipantCheckoutFields,
  getConfiguredParticipantCheckoutFields
} from '../participantCheckoutFields.js';
import { MEMBERSHIP_NUMBER_FIELD } from '../membership.js';
import { memberPricesEnabled } from '../memberPricesSetting.js';

// SEAM (#227 -> #225): the participant fields the admin wizard asks.
//
// ADR-0009 gives every participant field one definition and lets core decide
// where it appears (with empty slots that plugins fill). That model is not in
// core yet, so this file still uses the current mechanism (the fields enabled
// in Camp settings, drawn generically, plus the membership number). It is the
// only place the admin registration flow reads participant field
// definitions: swap its two functions for the ADR-0009 definitions and
// placement and the wizard and service follow.
//
// In the admin nothing is required: "Required" applies to parents only
// (ADR-0009).

export interface AdminParticipantField {
  code: string;
  label: string;
  type: 'text' | 'date' | 'select';
  placeholder?: string;
  /** Prefilled from the participant */
  value: string;
}

function toText(value: unknown): string {
  if (value === undefined || value === null) {
    return '';
  }
  if (value instanceof Date) {
    // Date columns (birth_date): as the date the organiser typed
    const y = value.getFullYear();
    const m = String(value.getMonth() + 1).padStart(2, '0');
    const d = String(value.getDate()).padStart(2, '0');
    return `${y}-${m}-${d}`;
  }
  return String(value);
}

function hasMemberPrice(variant: { member_price?: unknown } | null | undefined): boolean {
  return (
    !!variant &&
    variant.member_price !== undefined &&
    variant.member_price !== null &&
    variant.member_price !== ''
  );
}

/**
 * The participant fields for a registration on this variant, prefilled from
 * the participant's own fields (a column with the field's code). The
 * membership number appears when the variant has a member price and member
 * prices are switched on.
 */
export async function getAdminParticipantFields(
  participant: Record<string, unknown>,
  variant: { member_price?: unknown } | null
): Promise<AdminParticipantField[]> {
  const available = getAvailableParticipantCheckoutFields();
  const configured = await getConfiguredParticipantCheckoutFields();
  const fields: AdminParticipantField[] = [];
  if ((await memberPricesEnabled()) && hasMemberPrice(variant)) {
    fields.push({
      code: MEMBERSHIP_NUMBER_FIELD,
      label: 'Membership number',
      type: 'text',
      value: toText(participant[MEMBERSHIP_NUMBER_FIELD])
    });
  }
  for (const field of configured) {
    const definition = available.find((a) => a.code === field.code);
    fields.push({
      code: field.code,
      label: field.label || definition?.label || field.code,
      type: field.type || definition?.type || 'text',
      ...(definition?.placeholder ? { placeholder: definition.placeholder } : {}),
      value: toText(participant[field.code])
    });
  }
  return fields;
}

/**
 * The answers to store on the registration: the asked fields that were
 * filled in (nothing is required in the admin), checked and normalised by
 * plugins the same way as at checkout. A membership number is ignored while
 * member prices are switched off.
 */
export async function collectAdminParticipantAnswers(
  values: Record<string, unknown> | null | undefined
): Promise<Record<string, string>> {
  const source = values && typeof values === 'object' ? values : {};
  const fields = await getConfiguredParticipantCheckoutFields();
  const collected: Record<string, string> = {};
  for (const field of fields) {
    const text = toText(source[field.code]).trim();
    if (text !== '') {
      collected[field.code] = text;
    }
  }
  const membershipNumber = toText(source[MEMBERSHIP_NUMBER_FIELD]).trim();
  if (membershipNumber !== '' && (await memberPricesEnabled())) {
    collected[MEMBERSHIP_NUMBER_FIELD] = membershipNumber;
  }
  const result = await getValue<Record<string, string>>(
    'participantCheckoutExtraData',
    collected,
    { fields }
  );
  return result || {};
}
