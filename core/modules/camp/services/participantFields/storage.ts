import type { ParticipantFieldDefinition } from './definitions.js';
import { getParticipantFieldDefinitions } from './fieldService.js';
import type { Queryable } from './organiserFields.js';

// Where participant answers are stored (#225, ADR-0009):
// - a field with a dedicated participant column (birth_date,
//   membership_number, a plugin's national_number) keeps it there;
// - every other answer goes to the generic JSON store
//   participant.field_answers, keyed by field code.
// Each registration keeps its own copy of the answers as entered
// (cart_item_registration / order_item_registration extra_data), except the
// answers of a field with its own column: an order line doesn't copy those
// (#249), the participant keeps them.

export const FIELD_ANSWERS_COLUMN = 'field_answers';

// Identity and link columns: never filled or changed by an answer.
export const PROTECTED_PARTICIPANT_COLUMNS = new Set([
  'participant_id',
  'uuid',
  'first_name',
  'last_name',
  'customer_id',
  'customer_email',
  'created_at',
  FIELD_ANSWERS_COLUMN
]);

function db(connection: unknown): Queryable {
  return connection as Queryable;
}

function pad(n: number): string {
  return String(n).padStart(2, '0');
}

/** A stored value as answer text ('' for nothing); dates as YYYY-MM-DD. */
export function storedValueText(value: unknown): string {
  if (value === null || value === undefined) {
    return '';
  }
  if (value instanceof Date) {
    return `${value.getFullYear()}-${pad(value.getMonth() + 1)}-${pad(value.getDate())}`;
  }
  if (typeof value === 'boolean') {
    return value ? 'yes' : 'no';
  }
  if (typeof value === 'object') {
    return '';
  }
  return String(value).trim();
}

function jsonStore(row: Record<string, any>): Record<string, unknown> {
  const raw = row[FIELD_ANSWERS_COLUMN] ?? row.fieldAnswers;
  if (typeof raw === 'string') {
    try {
      const parsed = JSON.parse(raw);
      return parsed && typeof parsed === 'object' ? parsed : {};
    } catch {
      return {};
    }
  }
  return raw && typeof raw === 'object' ? raw : {};
}

function columnUsable(column: string | undefined): column is string {
  return !!column && !PROTECTED_PARTICIPANT_COLUMNS.has(column) && /^[a-z_][a-z0-9_]*$/.test(column);
}

/**
 * A participant's answers as stored (from a participant row, snake_case),
 * keyed by field code: what an encode made of them, never shown as such.
 * Only non-empty answers.
 */
export function readStoredAnswers(
  row: Record<string, any> | null | undefined,
  definitions: ParticipantFieldDefinition[]
): Record<string, string> {
  if (!row) {
    return {};
  }
  const store = jsonStore(row);
  const answers: Record<string, string> = {};
  for (const definition of definitions) {
    const text = storedValueText(columnUsable(definition.column) ? row[definition.column] : store[definition.code]);
    if (text !== '') {
      answers[definition.code] = text;
    }
  }
  return answers;
}

/**
 * A participant's stored answers (from a participant row, snake_case),
 * keyed by field code, as shown: a hidden field (display) gives what it
 * shows, never the kept answer. Only non-empty answers.
 */
export function readParticipantAnswers(
  row: Record<string, any> | null | undefined,
  definitions: ParticipantFieldDefinition[]
): Record<string, string> {
  const byCode = new Map(definitions.map((definition) => [definition.code, definition]));
  return Object.fromEntries(
    Object.entries(readStoredAnswers(row, definitions)).map(([code, text]) => [
      code,
      displayStored(byCode.get(code), text)
    ])
  );
}

/** A kept answer as shown: through the field's display, if it has one. */
export function displayStored(definition: ParticipantFieldDefinition | undefined, text: string): string {
  return text !== '' && typeof definition?.display === 'function' ? definition.display(text) : text;
}

/**
 * Kept answers (a registration's extra data) as shown: each through its
 * field's display. Answers of unknown fields are left as they are.
 */
export function displayAnswers(
  answers: Record<string, unknown> | null | undefined,
  definitions: ParticipantFieldDefinition[]
): Record<string, unknown> {
  const byCode = new Map(definitions.map((definition) => [definition.code, definition]));
  return Object.fromEntries(
    Object.entries(answers ?? {}).map(([code, value]) => [
      code,
      typeof value === 'string' ? displayStored(byCode.get(code), value) : value
    ])
  );
}

/**
 * A registration's answers to copy onto its order line: without the answers
 * of fields with their own participant column (birth date, membership
 * number, a plugin's national number), which only fill the participant.
 * Answers of unknown fields are kept.
 */
export function answersForOrderLine(
  answers: Record<string, unknown>,
  definitions: ParticipantFieldDefinition[]
): Record<string, unknown> {
  const withColumn = new Set(definitions.filter((d) => d.column !== undefined).map((d) => d.code));
  return Object.fromEntries(Object.entries(answers ?? {}).filter(([code]) => !withColumn.has(code)));
}

async function loadParticipant(connection: unknown, participantId: number): Promise<Record<string, any> | null> {
  const { rows } = await db(connection).query(`SELECT * FROM participant WHERE participant_id = $1`, [
    participantId
  ]);
  return rows[0] ?? null;
}

async function updateParticipant(
  connection: unknown,
  participantId: number,
  columns: Record<string, unknown>,
  jsonSet: Record<string, string>,
  jsonRemove: string[]
): Promise<void> {
  const sets: string[] = [];
  const params: unknown[] = [participantId];
  for (const [column, value] of Object.entries(columns)) {
    params.push(value);
    sets.push(`"${column}" = $${params.length}`);
  }
  if (Object.keys(jsonSet).length > 0 || jsonRemove.length > 0) {
    let expression = `COALESCE("${FIELD_ANSWERS_COLUMN}", '{}'::jsonb)`;
    if (jsonRemove.length > 0) {
      params.push(jsonRemove);
      expression = `(${expression} - $${params.length}::text[])`;
    }
    if (Object.keys(jsonSet).length > 0) {
      params.push(JSON.stringify(jsonSet));
      expression = `(${expression} || $${params.length}::jsonb)`;
    }
    sets.push(`"${FIELD_ANSWERS_COLUMN}" = ${expression}`);
  }
  if (sets.length === 0) {
    return;
  }
  await db(connection).query(`UPDATE participant SET ${sets.join(', ')} WHERE participant_id = $1`, params);
}

function isEmpty(value: unknown): boolean {
  return storedValueText(value) === '';
}

/**
 * When an order is placed: each answer fills the participant's answer
 * (column or JSON store) only when that is still empty, so the organiser's
 * edits win. Identity and link columns are never touched. An answer to a
 * field that is not defined now (a plugin switched off) only fills a column
 * with the same name, as before #225.
 */
export async function fillEmptyParticipantAnswers(
  connection: unknown,
  participantId: number,
  answers: Record<string, unknown>,
  definitions?: ParticipantFieldDefinition[]
): Promise<void> {
  const entries = Object.entries(answers ?? {}).filter(([, value]) => !isEmpty(value));
  if (entries.length === 0) {
    return;
  }
  const row = await loadParticipant(connection, participantId);
  if (!row) {
    return;
  }
  const defs = definitions ?? (await getParticipantFieldDefinitions());
  const byCode = new Map(defs.map((definition) => [definition.code, definition]));
  const store = jsonStore(row);
  const columns: Record<string, unknown> = {};
  const json: Record<string, string> = {};
  for (const [code, value] of entries) {
    const definition = byCode.get(code);
    const column = definition ? definition.column : code;
    if (column !== undefined) {
      if (
        columnUsable(column) &&
        Object.prototype.hasOwnProperty.call(row, column) &&
        isEmpty(row[column])
      ) {
        columns[column] = String(value).trim();
      }
    } else if (isEmpty(store[code])) {
      json[code] = String(value).trim();
    }
  }
  await updateParticipant(connection, participantId, columns, json, []);
}

/**
 * Participant data without the answers that writeParticipantAnswers stores
 * (their codes and columns), so the participant's own columns are saved as
 * before and each answer is stored once, where its field keeps it. A hidden
 * field (display) is always left out: what was posted for it is empty, shown
 * or a new answer, never a column value as it is.
 */
export async function withoutAnswers<T extends Record<string, any>>(
  data: T,
  answers: Record<string, unknown>,
  definitions?: ParticipantFieldDefinition[]
): Promise<T> {
  const defs = definitions ?? (await getParticipantFieldDefinitions());
  const byCode = new Map(defs.map((definition) => [definition.code, definition]));
  const rest: Record<string, any> = { ...data };
  const drop = (code: string) => {
    delete rest[code];
    const column = byCode.get(code)?.column;
    if (column && !PROTECTED_PARTICIPANT_COLUMNS.has(column)) {
      delete rest[column];
    }
  };
  for (const code of Object.keys(answers ?? {})) {
    drop(code);
  }
  for (const definition of defs) {
    if (typeof definition.display === 'function') {
      drop(definition.code);
    }
  }
  return rest as T;
}

/**
 * A registration for one of the customer's own participants (#244,
 * ADR-0014): the answers that replace the participant's, one per field asked
 * for that camp; an asked field left empty clears its answer (null). Fields
 * not asked are left out, so they stay as they are.
 */
export function answersToReplace(
  answers: Record<string, unknown>,
  askedCodes: string[]
): Record<string, string | null> {
  const replaced: Record<string, string | null> = {};
  for (const code of askedCodes) {
    const text = storedValueText(answers?.[code]);
    replaced[code] = text === '' ? null : text;
  }
  return replaced;
}

/**
 * The organiser's (or the customer's) edits: each answer is written directly,
 * overwriting what was stored; null clears it.
 */
export async function writeParticipantAnswers(
  connection: unknown,
  participantId: number,
  answers: Record<string, string | null>,
  definitions?: ParticipantFieldDefinition[]
): Promise<void> {
  const codes = Object.keys(answers ?? {});
  if (codes.length === 0) {
    return;
  }
  const defs = definitions ?? (await getParticipantFieldDefinitions());
  const byCode = new Map(defs.map((definition) => [definition.code, definition]));
  const columns: Record<string, unknown> = {};
  const json: Record<string, string> = {};
  const remove: string[] = [];
  for (const code of codes) {
    const value = answers[code];
    const definition = byCode.get(code);
    if (!definition) {
      continue;
    }
    if (definition.column !== undefined) {
      if (columnUsable(definition.column)) {
        columns[definition.column] = value === null || value === '' ? null : value;
      }
    } else if (value === null || value === '') {
      remove.push(code);
    } else {
      json[code] = value;
    }
  }
  await updateParticipant(connection, participantId, columns, json, remove);
}
