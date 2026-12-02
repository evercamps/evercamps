import { PARTICIPANT_FIELD_TYPES, type ParticipantFieldType } from './definitions.js';

// What the organiser types when creating or changing an organiser field
// (#225): checks, and the code made from the label. No database here.

export interface OrganiserFieldInput {
  label?: unknown;
  type?: unknown;
  options?: unknown;
}

// Names already used in the requests that carry participant answers, or by
// the participant itself; an organiser field never gets one of these codes.
const RESERVED_CODES = new Set([
  'participant_id',
  'uuid',
  'first_name',
  'last_name',
  'customer_id',
  'customer_email',
  'created_at',
  'updated_at',
  'field_answers',
  'sku',
  'qty',
  'product_variant_id',
  'participant',
  'extra_data',
  'payer_national_number'
]);

/** A code made from a label: lower case ASCII letters, digits and _. */
export function codeFromLabel(label: string): string {
  const base = label
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '')
    .slice(0, 50)
    .replace(/_+$/g, '');
  if (base === '') {
    return 'field';
  }
  return /^[a-z]/.test(base) ? base : `field_${base}`;
}

/** codeFromLabel, with _2, _3, ... when the code is already taken. */
export function uniqueCodeFromLabel(label: string, taken: Iterable<string>): string {
  const used = new Set(taken);
  const base = codeFromLabel(label);
  let code = base;
  let n = 2;
  while (used.has(code) || RESERVED_CODES.has(code)) {
    code = `${base}_${n}`;
    n += 1;
  }
  return code;
}

/** Checks what the organiser typed; throws a message for the organiser. */
export function normaliseOrganiserFieldInput(
  input: OrganiserFieldInput,
  current?: { type: ParticipantFieldType }
): { label: string; type: ParticipantFieldType; options: string[] | null } {
  const label = typeof input.label === 'string' ? input.label.trim() : '';
  if (label === '') {
    throw new Error('Enter a label for the field');
  }
  const type = (input.type === undefined && current ? current.type : input.type) as ParticipantFieldType;
  if (!(PARTICIPANT_FIELD_TYPES as readonly string[]).includes(type)) {
    throw new Error('Choose a type for the field');
  }
  let options: string[] | null = null;
  if (type === 'choice') {
    const raw = Array.isArray(input.options)
      ? input.options
      : typeof input.options === 'string'
        ? input.options.split(/\r?\n/)
        : [];
    options = [...new Set(raw.map((o) => String(o ?? '').trim()).filter((o) => o !== ''))];
    if (options.length === 0) {
      throw new Error('A choice list needs at least one option');
    }
  }
  return { label, type, options };
}
