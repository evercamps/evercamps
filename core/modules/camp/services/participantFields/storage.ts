import { isYesAnswer, type ParticipantFieldDefinition } from './definitions.js';
import { getParticipantFieldDefinitions } from './fieldService.js';
import type { Queryable } from './organiserFields.js';

// Where participant answers are stored (#225, ADR-0009):
// - a field with a dedicated participant column (birth_date,
//   membership_number, a plugin's national_number) keeps it there;
// - every other answer goes to the generic JSON store
//   participant.field_answers, keyed by field code.
// Each registration keeps its own copy of the answers as entered
// (cart_item_registration / order_item_registration extra_data).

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
 * A participant's stored answers (from a participant row, snake_case),
 * keyed by field code. Only non-empty answers.
 */
export function readParticipantAnswers(
  row: Record<string, any> | null | undefined,
  definitions: ParticipantFieldDefinition[]
): Record<string, string> {
  if (!row) {
    return {};
  }
  const store = jsonStore(row);
  const answers: Record<string, string> = {};
  for (const definition of definitions) {
    const raw = columnUsable(definition.column) ? row[definition.column] : store[definition.code];
    const text = storedValueText(raw);
    if (text !== '') {
      answers[definition.code] = text;
    }
    const notApplicable = definition.notApplicable;
    if (notApplicable) {
      const flag = columnUsable(notApplicable.column) ? row[notApplicable.column] : store[notApplicable.code];
      if (isYesAnswer(flag)) {
        answers[notApplicable.code] = 'yes';
      }
    }
  }
  return answers;
}

/**
 * The definitions by the code of their "not applicable" flag: the flag is
 * stored with its field (definitions.ts, notApplicable).
 */
function byNotApplicableCode(
  definitions: ParticipantFieldDefinition[]
): Map<string, ParticipantFieldDefinition> {
  const map = new Map<string, ParticipantFieldDefinition>();
  for (const definition of definitions) {
    if (definition.notApplicable) {
      map.set(definition.notApplicable.code, definition);
    }
  }
  return map;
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
  const flags = byNotApplicableCode(defs);
  const store = jsonStore(row);
  const columns: Record<string, unknown> = {};
  const json: Record<string, string> = {};
  for (const [code, value] of entries) {
    const flagOf = flags.get(code);
    if (flagOf) {
      // "Not applicable" only fills in when the participant has neither an
      // answer nor the flag yet
      const { column } = flagOf.notApplicable!;
      const answers = readParticipantAnswers(row, [flagOf]);
      if (isYesAnswer(value) && answers[flagOf.code] === undefined && answers[code] === undefined) {
        if (column !== undefined) {
          if (columnUsable(column) && Object.prototype.hasOwnProperty.call(row, column)) {
            columns[column] = true;
          }
        } else {
          json[code] = 'yes';
        }
      }
      continue;
    }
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
 * before and each answer is stored once, where its field keeps it.
 */
export async function withoutAnswers<T extends Record<string, any>>(
  data: T,
  answers: Record<string, unknown>,
  definitions?: ParticipantFieldDefinition[]
): Promise<T> {
  const codes = Object.keys(answers ?? {});
  if (codes.length === 0) {
    return { ...data };
  }
  const defs = definitions ?? (await getParticipantFieldDefinitions());
  const byCode = new Map(defs.map((definition) => [definition.code, definition]));
  const rest: Record<string, any> = { ...data };
  const flags = byNotApplicableCode(defs);
  for (const code of codes) {
    delete rest[code];
    const column = byCode.get(code)?.column ?? flags.get(code)?.notApplicable?.column;
    if (column && !PROTECTED_PARTICIPANT_COLUMNS.has(column)) {
      delete rest[column];
    }
  }
  return rest as T;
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
  const flags = byNotApplicableCode(defs);
  const columns: Record<string, unknown> = {};
  const json: Record<string, string> = {};
  const remove: string[] = [];
  for (const code of codes) {
    const value = answers[code];
    const flagOf = flags.get(code);
    if (flagOf) {
      // "Not applicable": a boolean column, or 'yes' in the JSON store
      const { column } = flagOf.notApplicable!;
      if (column !== undefined) {
        if (columnUsable(column)) {
          columns[column] = isYesAnswer(value);
        }
      } else if (isYesAnswer(value)) {
        json[code] = 'yes';
      } else {
        remove.push(code);
      }
      continue;
    }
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
