import { pool } from '../../../../lib/postgres/connection.js';
import {
  answerText,
  checkValueByType,
  getRegisteredParticipantFields,
  type ParticipantFieldDefinition,
  type ParticipantFieldTarget,
  type ParticipantFieldType
} from './definitions.js';
import { loadOrganiserFields } from './organiserFields.js';
import {
  getFieldSettings,
  mergeFieldSettings,
  type ParticipantFieldWithSetting,
  REGISTRATION_FIELDS_SETTING
} from './settings.js';

// The participant field service (#225, ADR-0009). Two operations:
//
// - fieldsToAsk(target): the fields to ask for a product/variant, from the
//   definitions and Camp settings: Not asked fields left out, conditions
//   applied, in position order, marked required or not and drawn by plugin
//   or not.
// - collectAnswers(values, target): the answers to keep from a request: only
//   the fields to ask, the required check, each field's type check and own
//   validation/normalisation.
//
// Used by add-to-cart, cart edit, the admin participant page and the account
// page. "Required" applies only when registering (add-to-cart, cart edit),
// not on the admin participant and account pages.
//
// Registration fields (GLOSSARY.md) go through the same service. They have
// their own list (registrationFieldsToAsk), so they never show up where the
// participant is meant; only collectAnswers takes both, because a request to
// register someone answers both.

export interface AskedParticipantField {
  code: string;
  label: string;
  type: ParticipantFieldType;
  options: string[];
  placeholder: string | null;
  required: boolean;
  drawnByPlugin: boolean;
}

export type ParticipantAnswers = Record<string, string>;

/**
 * Every definition: core, active plugins and the organiser's fields. Pass a
 * connection to read the organiser's fields inside a transaction.
 */
export async function getParticipantFieldDefinitions(connection: unknown = pool): Promise<ParticipantFieldDefinition[]> {
  const registered = getRegisteredParticipantFields();
  const codes = new Set(registered.map((field) => field.code));
  const organiser = (await loadOrganiserFields(connection)).filter((field) => !codes.has(field.code));
  return [...registered, ...organiser];
}

/** Every field with its Camp settings (state, label, position), in order. */
export async function listParticipantFields(connection: unknown = pool): Promise<ParticipantFieldWithSetting[]> {
  return mergeFieldSettings(await getParticipantFieldDefinitions(connection), await getFieldSettings());
}

/** The definitions of the organiser's registration fields. */
export async function getRegistrationFieldDefinitions(
  connection: unknown = pool
): Promise<ParticipantFieldDefinition[]> {
  const codes = new Set(getRegisteredParticipantFields().map((field) => field.code));
  return (await loadOrganiserFields(connection, 'registration')).filter((field) => !codes.has(field.code));
}

/** Every registration field with its Camp settings, in order. */
export async function listRegistrationFields(connection: unknown = pool): Promise<ParticipantFieldWithSetting[]> {
  return mergeFieldSettings(
    await getRegistrationFieldDefinitions(connection),
    await getFieldSettings(REGISTRATION_FIELDS_SETTING)
  );
}

function toAsked(field: ParticipantFieldWithSetting): AskedParticipantField {
  return {
    code: field.code,
    label: field.label,
    type: field.type,
    options: field.options ?? [],
    placeholder: field.placeholder ?? null,
    required: field.state === 'required',
    drawnByPlugin: field.drawnByPlugin === true
  };
}

async function applies(field: ParticipantFieldDefinition, target: ParticipantFieldTarget | null): Promise<boolean> {
  if (typeof field.condition !== 'function') {
    return true;
  }
  try {
    return (await field.condition(target)) === true;
  } catch {
    return false;
  }
}

async function resolveFieldsToAsk(
  target: ParticipantFieldTarget | null,
  fields?: ParticipantFieldWithSetting[]
): Promise<{ asked: AskedParticipantField; definition: ParticipantFieldWithSetting }[]> {
  const all = fields ?? (await listParticipantFields());
  const result = [];
  for (const field of all) {
    if (field.state === 'not_asked' || !(await applies(field, target))) {
      continue;
    }
    result.push({ asked: toAsked(field), definition: field });
  }
  return result;
}

/**
 * The fields to ask for a product/variant (target), in order. Pass `null` on
 * screens that are not about one camp (admin participant, account page).
 */
export async function fieldsToAsk(target: ParticipantFieldTarget | null): Promise<AskedParticipantField[]> {
  return (await resolveFieldsToAsk(target)).map(({ asked }) => asked);
}

/**
 * The registration fields to ask, in order, after the participant fields.
 * They have no condition: every camp asks the same ones.
 */
export async function registrationFieldsToAsk(connection: unknown = pool): Promise<AskedParticipantField[]> {
  return (await resolveFieldsToAsk(null, await listRegistrationFields(connection))).map(({ asked }) => asked);
}

function toValues(source: unknown): Record<string, unknown> {
  if (typeof source === 'string') {
    try {
      const parsed = JSON.parse(source);
      return parsed && typeof parsed === 'object' ? parsed : {};
    } catch {
      return {};
    }
  }
  return source && typeof source === 'object' ? (source as Record<string, unknown>) : {};
}

async function checkAnswer(
  definition: ParticipantFieldDefinition,
  label: string,
  text: string,
  target: ParticipantFieldTarget | null,
  values: Record<string, unknown>
): Promise<string> {
  const typed = checkValueByType(definition, label, text);
  if (typeof definition.validate !== 'function') {
    return typed;
  }
  const validated = await definition.validate(typed, { field: definition, label, target, values });
  return answerText(validated);
}

/** The answer as kept: through the field's encode, if it has one. */
function encodeAnswer(definition: ParticipantFieldDefinition, answer: string): string {
  return answer !== '' && typeof definition.encode === 'function' ? definition.encode(answer) : answer;
}

export interface CollectOptions {
  // false on the admin participant page: an organiser may leave a required
  // field empty and complete it later.
  enforceRequired?: boolean;
  // The answers this registration kept so far (cart edit), as stored: a
  // hidden field posted back as shown keeps its answer.
  kept?: Record<string, unknown> | null;
  // Where the organiser's fields are read, e.g. inside a transaction
  connection?: unknown;
}

/** A field whose kept answer is never given back, only shown (display). */
export function isHiddenField(definition: ParticipantFieldDefinition | undefined): boolean {
  return typeof definition?.display === 'function';
}

/**
 * Whether a posted value of a hidden field is what is shown of its kept
 * answer, sent back unchanged: then the kept answer stays.
 */
function isShownValue(text: string, shown: string): boolean {
  return shown !== '' && text === shown;
}

/**
 * The answers to keep from a request body (or a registration's extra data)
 * for the participant and registration fields asked for this target. Throws a message for the parent when
 * a required answer is missing or an answer is invalid. Answers for fields
 * that are not asked are ignored; empty optional answers are skipped.
 */
export async function collectAnswers(
  source: unknown,
  target: ParticipantFieldTarget | null,
  { enforceRequired = true, kept = null, connection = pool }: CollectOptions = {}
): Promise<ParticipantAnswers> {
  const values = toValues(source);
  const keptValues = toValues(kept);
  const collected: ParticipantAnswers = {};
  const fields = [...(await listParticipantFields(connection)), ...(await listRegistrationFields(connection))];
  for (const { asked, definition } of await resolveFieldsToAsk(target, fields)) {
    const text = answerText(values[asked.code]);
    if (isHiddenField(definition)) {
      const keptAnswer = answerText(keptValues[asked.code]);
      if (keptAnswer !== '' && isShownValue(text, definition.display!(keptAnswer))) {
        collected[asked.code] = keptAnswer;
        continue;
      }
    }
    if (text === '') {
      if (asked.required && enforceRequired) {
        throw new Error(`${asked.label} is required`);
      }
      continue;
    }
    const answer = await checkAnswer(definition, asked.label, text, target, values);
    if (answer !== '') {
      collected[asked.code] = encodeAnswer(definition, answer);
    }
  }
  return collected;
}

export interface ParticipantFieldWithAnswer extends AskedParticipantField {
  asked: boolean;
  value: string | null;
}

/**
 * The fields of the admin participant page: every asked field, plus every
 * field that still has an answer whatever its state, so no data is hidden.
 * A field whose condition rules it out everywhere (the membership number
 * while member prices are off, ADR-0006) stays hidden. Required is shown but
 * never enforced there. With `fields`: the same for the registration fields of
 * one registration.
 */
export async function fieldsWithAnswers(
  answers: Record<string, string>,
  fields?: ParticipantFieldWithSetting[]
): Promise<ParticipantFieldWithAnswer[]> {
  const all = fields ?? (await listParticipantFields());
  const asked = new Map((await resolveFieldsToAsk(null, all)).map((entry) => [entry.asked.code, entry.asked]));
  const result: ParticipantFieldWithAnswer[] = [];
  for (const field of all) {
    const askedField = asked.get(field.code);
    const value = answers[field.code];
    if (!askedField && (value === undefined || !(await applies(field, null)))) {
      continue;
    }
    result.push({
      ...(askedField ?? { ...toAsked(field), required: false }),
      asked: !!askedField,
      value: value ?? null
    });
  }
  return result;
}

export interface EditOptions {
  // Codes that already have an answer on the participant: they can be
  // changed even when the field is no longer asked.
  answeredCodes?: Iterable<string>;
  // The participant's answers as shown (readParticipantAnswers): a hidden
  // field posted back as shown is left as it is.
  shownAnswers?: Record<string, string>;
  enforceRequired?: boolean;
  // The fields that can be edited; default: the participant fields
  fields?: ParticipantFieldWithSetting[];
}

/**
 * Edited answers of an existing participant (admin participant page, account
 * page): only the fields that are asked (not about one camp) or already have
 * an answer, and only when they were posted. An empty value clears the
 * answer (null); a hidden field posted back as shown keeps it. Required isn't checked
 * unless asked for: neither the admin participant page nor the account page
 * enforces it.
 */
export async function collectEditedAnswers(
  source: unknown,
  { answeredCodes, shownAnswers = {}, enforceRequired = false, fields }: EditOptions = {}
): Promise<Record<string, string | null>> {
  const values = toValues(source);
  const answered = new Set(answeredCodes ?? Object.keys(shownAnswers));
  const all = fields ?? (await listParticipantFields());
  const asked = new Map((await resolveFieldsToAsk(null, all)).map((entry) => [entry.asked.code, entry]));
  const edited: Record<string, string | null> = {};
  const posted = (code: string) => Object.prototype.hasOwnProperty.call(values, code);
  for (const field of all) {
    if (!posted(field.code)) {
      continue;
    }
    const askedEntry = asked.get(field.code);
    if (!askedEntry && !answered.has(field.code)) {
      continue;
    }
    const text = answerText(values[field.code]);
    if (isHiddenField(field) && isShownValue(text, shownAnswers[field.code] ?? '')) {
      continue;
    }
    if (text === '') {
      if (enforceRequired && askedEntry?.asked.required) {
        throw new Error(`${field.label} is required`);
      }
      edited[field.code] = null;
      continue;
    }
    const answer = await checkAnswer(field, field.label, text, null, values);
    edited[field.code] = answer === '' ? null : encodeAnswer(field, answer);
  }
  return edited;
}
