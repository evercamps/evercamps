import type { ParticipantFieldDefinition, ParticipantFieldType } from './definitions.js';
import {
  normaliseOrganiserFieldInput,
  uniqueCodeFromLabel,
  type OrganiserFieldInput
} from './organiserFieldInput.js';

// Organiser fields (#225, ADR-0009): participant fields the organiser creates
// on Camp settings. Stored as definitions in participant_field; their answers
// go to the participant's JSON store (participant.field_answers) and the
// registration copies (cart_item_registration / order_item_registration
// extra_data). The code is made from the label when the field is created and
// never changes. While answers exist, the type can't change and the field
// can't be deleted; "erase answers" removes them first.

export interface Queryable {
  query: (sql: string, params?: unknown[]) => Promise<{ rows: any[]; rowCount?: number | null }>;
}

export interface OrganiserFieldRow {
  participant_field_id: number;
  code: string;
  label: string;
  type: ParticipantFieldType;
  options: string[] | null;
}

function db(connection: unknown): Queryable {
  return connection as Queryable;
}

function toDefinition(row: OrganiserFieldRow): ParticipantFieldDefinition {
  const options = Array.isArray(row.options) ? row.options.map(String) : [];
  return {
    code: row.code,
    label: row.label,
    type: row.type,
    ...(row.type === 'choice' ? { options } : {}),
    source: 'organiser'
  };
}

export async function loadOrganiserFields(connection: unknown): Promise<ParticipantFieldDefinition[]> {
  const { rows } = await db(connection).query(
    `SELECT participant_field_id, code, label, type, options
     FROM participant_field
     ORDER BY participant_field_id`
  );
  return rows.map((row) => toDefinition(row as OrganiserFieldRow));
}

export async function findOrganiserField(connection: unknown, code: string): Promise<OrganiserFieldRow | null> {
  const { rows } = await db(connection).query(
    `SELECT participant_field_id, code, label, type, options FROM participant_field WHERE code = $1`,
    [code]
  );
  return (rows[0] as OrganiserFieldRow) ?? null;
}

/**
 * Whether any participant (JSON store) or registration copy (cart or order)
 * still has an answer for this code.
 */
export async function fieldHasAnswers(connection: unknown, code: string): Promise<boolean> {
  const { rows } = await db(connection).query(
    `SELECT
       EXISTS (SELECT 1 FROM participant WHERE field_answers ? $1)
       OR EXISTS (
         SELECT 1 FROM cart_item_registration
         WHERE extra_data IS NOT NULL AND json_typeof(extra_data) = 'object' AND extra_data::jsonb ? $1
       )
       OR EXISTS (
         SELECT 1 FROM order_item_registration
         WHERE extra_data IS NOT NULL AND json_typeof(extra_data) = 'object' AND extra_data::jsonb ? $1
       ) AS has_answers`,
    [code]
  );
  return rows[0]?.has_answers === true;
}

/**
 * Creates an organiser field. `takenCodes` are the codes of the fields from
 * core and plugins; existing organiser codes are read here.
 */
export async function createOrganiserField(
  connection: unknown,
  input: OrganiserFieldInput,
  takenCodes: Iterable<string>
): Promise<ParticipantFieldDefinition> {
  const { label, type, options } = normaliseOrganiserFieldInput(input);
  const { rows: existing } = await db(connection).query(`SELECT code FROM participant_field`);
  const code = uniqueCodeFromLabel(label, [...takenCodes, ...existing.map((r) => r.code)]);
  const { rows } = await db(connection).query(
    `INSERT INTO participant_field (code, label, type, options)
     VALUES ($1, $2, $3, $4::jsonb)
     RETURNING participant_field_id, code, label, type, options`,
    [code, label, type, options === null ? null : JSON.stringify(options)]
  );
  return toDefinition(rows[0] as OrganiserFieldRow);
}

/** Changes label, type and options; the type only while there are no answers. */
export async function updateOrganiserField(
  connection: unknown,
  code: string,
  input: OrganiserFieldInput
): Promise<ParticipantFieldDefinition> {
  const current = await findOrganiserField(connection, code);
  if (!current) {
    throw new Error('Participant field not found');
  }
  const { label, type, options } = normaliseOrganiserFieldInput(input, current);
  if (type !== current.type && (await fieldHasAnswers(connection, code))) {
    throw new Error(
      'The type of this field can\'t change while participants or registrations have an answer. Erase the answers first.'
    );
  }
  const { rows } = await db(connection).query(
    `UPDATE participant_field SET label = $2, type = $3, options = $4::jsonb
     WHERE code = $1
     RETURNING participant_field_id, code, label, type, options`,
    [code, label, type, options === null ? null : JSON.stringify(options)]
  );
  return toDefinition(rows[0] as OrganiserFieldRow);
}

/** Deletes a field without answers; with answers, it is refused. */
export async function deleteOrganiserField(connection: unknown, code: string): Promise<void> {
  const current = await findOrganiserField(connection, code);
  if (!current) {
    throw new Error('Participant field not found');
  }
  if (await fieldHasAnswers(connection, code)) {
    throw new Error(
      'This field still has answers, so it can\'t be deleted. Set it to "Not asked" instead, or erase its answers first.'
    );
  }
  await db(connection).query(`DELETE FROM participant_field WHERE code = $1`, [code]);
}

/**
 * Removes every answer to the field from participants and from registration
 * copies (cart and order). Run it inside one transaction: the caller starts
 * and commits it.
 */
export async function eraseOrganiserFieldAnswers(connection: unknown, code: string): Promise<void> {
  const current = await findOrganiserField(connection, code);
  if (!current) {
    throw new Error('Participant field not found');
  }
  await db(connection).query(
    `UPDATE participant SET field_answers = field_answers - $1 WHERE field_answers ? $1`,
    [code]
  );
  for (const table of ['cart_item_registration', 'order_item_registration']) {
    await db(connection).query(
      `UPDATE ${table}
       SET extra_data = (extra_data::jsonb - $1)::json
       WHERE extra_data IS NOT NULL AND json_typeof(extra_data) = 'object' AND extra_data::jsonb ? $1`,
      [code]
    );
  }
}
