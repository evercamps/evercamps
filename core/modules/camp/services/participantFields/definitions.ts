import { parseDateText, todayIso } from '../../../../lib/util/dateText.js';
import { getValueSync } from '../../../../lib/util/registry.js';
import { memberPricesEnabled } from '../memberPricesSetting.js';
import { MEMBERSHIP_NUMBER_FIELD } from '../membership.js';

// Participant field (GLOSSARY.md, ADR-0009): something the organiser wants to
// know about a participant, asked when the participant is registered. Every
// field, from core, a plugin or the organiser, has exactly one definition;
// core decides where it appears (product page, cart, admin participant page,
// account page).
//
// Core registers birth_date and membership_number. A plugin adds its own from
// its bootstrap through the `participantFields` value processor:
//
//   addProcessor('participantFields', (fields) => [
//     ...fields,
//     {
//       code: 'national_number',
//       label: 'National number',
//       type: 'text',
//       column: 'national_number',              // or leave out: JSON store
//       drawnByPlugin: true,                    // core only places a slot
//       condition: (target) => ...,             // asked only for some camps
//       validate: (value) => digitsOnly(value), // throw to reject
//       neverRequired: true,                    // Not asked or Optional only
//       encode: (value) => encrypt(value),      // how the answer is kept
//       display: (stored) => mask(stored),      // and shown back (hidden)
//       sensitive: true                         // never offered in an export
//     }
//   ]);
//
// Organiser fields are definitions in the database (organiserFields.ts).

export const PARTICIPANT_FIELD_TYPES = ['text', 'long_text', 'date', 'choice', 'yes_no'] as const;
export type ParticipantFieldType = (typeof PARTICIPANT_FIELD_TYPES)[number];

export const PARTICIPANT_FIELD_STATES = ['not_asked', 'optional', 'required'] as const;
export type ParticipantFieldState = (typeof PARTICIPANT_FIELD_STATES)[number];

/**
 * What an organiser field is about (GLOSSARY.md): the participant, or one
 * registration (a registration field, such as remarks).
 */
export type FieldSubject = 'participant' | 'registration';

export type ParticipantFieldSource = 'core' | 'plugin' | 'organiser';

/**
 * What a field is asked for: the product and variant rows (as in the
 * database, snake_case) of the camp being registered for. `null` on screens
 * that are not about one camp (admin participant page, account page): a
 * condition should then say whether the field can apply to some camp.
 */
export interface ParticipantFieldTarget {
  product?: Record<string, any> | null;
  variant?: Record<string, any> | null;
}

export interface ParticipantFieldValidationContext {
  field: ParticipantFieldDefinition;
  // The label shown to the parent (with the organiser's override)
  label: string;
  target: ParticipantFieldTarget | null;
  // Everything that was posted with the answer (e.g. a companion checkbox)
  values: Record<string, unknown>;
}

export interface ParticipantFieldDefinition {
  code: string;
  // Default label; the organiser can override it in Camp settings
  label: string;
  type: ParticipantFieldType;
  // Choice list options
  options?: string[];
  placeholder?: string;
  // The plugin draws the input itself: core places an empty Area named
  // after the field (participantFieldSlotId) and draws nothing.
  drawnByPlugin?: boolean;
  // Whether the field is asked for this product/variant. No condition =
  // asked everywhere.
  condition?: (target: ParticipantFieldTarget | null) => boolean | Promise<boolean>;
  // Checks and normalises this field's (non-empty) value only. Throw an Error
  // to reject; its message is shown to the parent. Return the value to keep.
  validate?: (
    value: string,
    context: ParticipantFieldValidationContext
  ) => string | null | undefined | Promise<string | null | undefined>;
  // How a checked answer is kept (e.g. encrypted): runs after validate,
  // wherever core keeps the answer (the cart registration, the participant).
  // Defaults to the answer as it is.
  encode?: (value: string) => string;
  // A hidden answer (e.g. a masked national number, ADR-0012): what is shown
  // of a kept answer, wherever core gives one back (the participant's
  // answers, the cart's registrations, the admin wizard). Core never gives
  // the kept answer itself. The shown value posted back unchanged keeps what
  // is saved; empty clears it and anything else replaces it, as for any
  // field.
  display?: (stored: string) => string;
  // A dedicated participant column; without it, answers go to the generic
  // JSON store (participant.field_answers), keyed by code.
  column?: string;
  // A state the organiser can't change (the membership number: optional)
  fixedState?: ParticipantFieldState;
  // The organiser can choose Not asked or Optional, never Required (the
  // national number: a parent may always leave it empty). A stored
  // "required" counts as optional.
  neverRequired?: boolean;
  // Sensitive field (GLOSSARY.md): too private to leave the shop, such as a
  // child's national number. The organiser still sees and edits it on the
  // participant, but it is never offered in, or accepted by, the
  // registrations export (#228). Core fields are not sensitive; organiser
  // fields never are (organiserFields.ts doesn't set it).
  sensitive?: boolean;
  // Filled in by core
  source?: ParticipantFieldSource;
}

export { participantFieldSlotId } from './slot.js';

// Membership number (ADR-0006, ADR-0009): always optional, because empty is
// how a customer says "not a member". Asked only while member prices are on
// and the variant has a member price.
async function membershipNumberCondition(target: ParticipantFieldTarget | null): Promise<boolean> {
  if (!(await memberPricesEnabled())) {
    return false;
  }
  if (!target || !target.variant) {
    return true;
  }
  const price = target.variant.member_price ?? target.variant.memberPrice;
  return price !== null && price !== undefined && price !== '';
}

export const CORE_PARTICIPANT_FIELDS: ParticipantFieldDefinition[] = [
  {
    code: 'birth_date',
    label: 'Date of Birth',
    type: 'date',
    column: 'birth_date',
    source: 'core',
    validate: (value, { label }) => {
      if (value > todayIso()) {
        throw new Error(`${label} can't be in the future`);
      }
      return value;
    }
  },
  {
    code: MEMBERSHIP_NUMBER_FIELD,
    label: 'Membership number (members only)',
    type: 'text',
    column: 'membership_number',
    fixedState: 'optional',
    condition: membershipNumberCondition,
    source: 'core'
  }
];

const CODE_PATTERN = /^[a-z][a-z0-9_]*$/;

function isValidDefinition(field: unknown): field is ParticipantFieldDefinition {
  const f = field as ParticipantFieldDefinition;
  return (
    !!f &&
    typeof f.code === 'string' &&
    CODE_PATTERN.test(f.code) &&
    typeof f.label === 'string' &&
    (PARTICIPANT_FIELD_TYPES as readonly string[]).includes(f.type)
  );
}

/**
 * The fields from core and active plugins, without duplicate codes (the first
 * registration wins). Organiser fields come from the database: see
 * getParticipantFieldDefinitions in fieldService.ts.
 */
export function getRegisteredParticipantFields(): ParticipantFieldDefinition[] {
  const fields = getValueSync<ParticipantFieldDefinition[]>('participantFields', CORE_PARTICIPANT_FIELDS, {});
  const seen = new Set<string>();
  const result: ParticipantFieldDefinition[] = [];
  for (const field of Array.isArray(fields) ? fields : []) {
    if (!isValidDefinition(field) || seen.has(field.code)) {
      continue;
    }
    seen.add(field.code);
    result.push({ ...field, source: field.source ?? 'plugin' });
  }
  return result;
}

const YES = new Set(['yes', 'true', '1', 'on', 'y']);
const NO = new Set(['no', 'false', '0', 'off', 'n']);

/**
 * Checks a non-empty, trimmed value against the field's input type and
 * returns it normalised (yes/no become 'yes' / 'no'). Throws a message for
 * the parent.
 */
export function checkValueByType(
  field: Pick<ParticipantFieldDefinition, 'type' | 'options'>,
  label: string,
  text: string
): string {
  switch (field.type) {
    case 'date': {
      // Typed as DD-MM-YYYY (YYYY-MM-DD is accepted too), stored as YYYY-MM-DD
      const iso = parseDateText(text);
      if (!iso) {
        throw new Error(`${label}: enter a valid date (DD-MM-YYYY)`);
      }
      return iso;
    }
    case 'choice':
      if (!(field.options ?? []).includes(text)) {
        throw new Error(`${label}: choose one of the options`);
      }
      return text;
    case 'yes_no': {
      const lower = text.toLowerCase();
      if (YES.has(lower)) return 'yes';
      if (NO.has(lower)) return 'no';
      throw new Error(`${label}: answer yes or no`);
    }
    default:
      return text;
  }
}

/** Whether a posted or stored yes/no value (a checkbox: 1, true, 'yes', 'on') is yes. */
export function isYesAnswer(value: unknown): boolean {
  if (value === true || value === 1) {
    return true;
  }
  return typeof value === 'string' && YES.has(value.trim().toLowerCase());
}

/** A posted value as trimmed text ('' for nothing). Booleans become yes/no. */
export function answerText(value: unknown): string {
  if (value === undefined || value === null) {
    return '';
  }
  if (typeof value === 'boolean') {
    return value ? 'yes' : 'no';
  }
  if (typeof value === 'object') {
    return '';
  }
  return String(value).trim();
}
