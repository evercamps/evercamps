import type { ParticipantFieldDefinition } from './definitions.js';
import type { Queryable } from './organiserFields.js';
import { FIELD_ANSWERS_COLUMN, readParticipantAnswers, storedValueText } from './storage.js';

// The answers to registration fields (GLOSSARY.md, ADR-0009). The registration
// holds the current answers (registration.field_answers): shown, exported and
// edited by the organiser. The order line keeps its copy of what was entered,
// as it does for participant fields.

/**
 * What was entered when registering, split by what each answer is about: the
 * registration's own answers, and the rest, which may fill the participant.
 */
export function splitRegistrationAnswers(
  answers: Record<string, unknown> | null | undefined,
  registrationDefinitions: ParticipantFieldDefinition[]
): { registration: Record<string, string>; participant: Record<string, unknown> } {
  const codes = new Set(registrationDefinitions.map((definition) => definition.code));
  const registration: Record<string, string> = {};
  const participant: Record<string, unknown> = {};
  for (const [code, value] of Object.entries(answers ?? {})) {
    if (!codes.has(code)) {
      participant[code] = value;
      continue;
    }
    const text = storedValueText(value);
    if (text !== '') {
      registration[code] = text;
    }
  }
  return { registration, participant };
}

/** The current answers of these registrations, by registration id. */
export async function loadRegistrationAnswers(
  connection: unknown,
  registrationIds: number[],
  definitions: ParticipantFieldDefinition[]
): Promise<Map<number, Record<string, string>>> {
  if (registrationIds.length === 0 || definitions.length === 0) {
    return new Map();
  }
  const { rows } = await (connection as Queryable).query(
    `SELECT registration_id, ${FIELD_ANSWERS_COLUMN} FROM registration WHERE registration_id = ANY($1::int[])`,
    [registrationIds]
  );
  return new Map(rows.map((row) => [Number(row.registration_id), readParticipantAnswers(row, definitions)]));
}

/** The organiser's edits: each answer overwrites the stored one, null clears it. */
export async function writeRegistrationAnswers(
  connection: unknown,
  registrationId: number,
  answers: Record<string, string | null>
): Promise<void> {
  const set = Object.fromEntries(Object.entries(answers).filter(([, value]) => value !== null && value !== ''));
  const remove = Object.keys(answers).filter((code) => !(code in set));
  if (Object.keys(answers).length === 0) {
    return;
  }
  await (connection as Queryable).query(
    `UPDATE registration
     SET ${FIELD_ANSWERS_COLUMN} = (${FIELD_ANSWERS_COLUMN} - $2::text[]) || $3::jsonb
     WHERE registration_id = $1`,
    [registrationId, remove, JSON.stringify(set)]
  );
}
