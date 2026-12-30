import { getSetting } from '../../../setting/services/setting.js';
import {
  PARTICIPANT_FIELD_STATES,
  type ParticipantFieldDefinition,
  type ParticipantFieldState
} from './definitions.js';

// The Camp settings of the participant fields: per field code its state (not
// asked / optional / required), a label override and a position. Fields
// without an entry are not asked. Entries of fields whose plugin is switched
// off are kept, so switching the plugin back on restores them.

export const PARTICIPANT_FIELDS_SETTING = 'participant_fields';
// The same for registration fields (GLOSSARY.md), in their own order
export const REGISTRATION_FIELDS_SETTING = 'registration_fields';
// The setting before #225: the configured fields only ({code, label, type,
// required}). Converted by the camp migration Version-1.0.8.
export const LEGACY_PARTICIPANT_FIELDS_SETTING = 'participant_checkout_fields';

export interface ParticipantFieldSettingEntry {
  code: string;
  state: ParticipantFieldState;
  // Empty = the field's own label
  label?: string | null;
  position: number;
}

/** A definition with its Camp settings applied. */
export interface ParticipantFieldWithSetting extends ParticipantFieldDefinition {
  state: ParticipantFieldState;
  defaultLabel: string;
  position: number;
}

function parseJson(raw: unknown): unknown {
  if (typeof raw !== 'string') {
    return raw;
  }
  try {
    return JSON.parse(raw);
  } catch {
    return null;
  }
}

function isState(value: unknown): value is ParticipantFieldState {
  return (PARTICIPANT_FIELD_STATES as readonly string[]).includes(String(value));
}

/** Reads a stored or posted setting value: entries with a code, deduplicated. */
export function parseFieldSettings(raw: unknown): ParticipantFieldSettingEntry[] {
  const parsed = parseJson(raw);
  const list = Array.isArray(parsed)
    ? parsed
    : parsed && typeof parsed === 'object'
      ? Object.values(parsed as Record<string, unknown>)
      : [];
  const seen = new Set<string>();
  const entries: ParticipantFieldSettingEntry[] = [];
  list.forEach((item: any, index: number) => {
    const code = typeof item?.code === 'string' ? item.code.trim() : '';
    if (!code || seen.has(code)) {
      return;
    }
    seen.add(code);
    const label = typeof item.label === 'string' ? item.label.trim() : '';
    const position = Number(item.position);
    entries.push({
      code,
      state: isState(item.state) ? item.state : 'not_asked',
      label: label === '' ? null : label,
      position: Number.isFinite(position) ? position : index
    });
  });
  return entries;
}

export async function getFieldSettings(
  setting: string = PARTICIPANT_FIELDS_SETTING
): Promise<ParticipantFieldSettingEntry[]> {
  return parseFieldSettings(await getSetting<unknown>(setting, null));
}

/**
 * The state a field gets: its fixed state if it has one, otherwise the
 * organiser's choice, with Required lowered to Optional for a field that is
 * never required (the national number).
 */
export function effectiveFieldState(
  definition: ParticipantFieldDefinition,
  state: ParticipantFieldState | undefined
): ParticipantFieldState {
  if (definition.fixedState) {
    return definition.fixedState;
  }
  const chosen = state ?? 'not_asked';
  return definition.neverRequired && chosen === 'required' ? 'optional' : chosen;
}

/**
 * Every definition with its state, label and position, in position order.
 * Fields without an entry are not asked and come last, in registration
 * order. A fixed state (the membership number) can't be changed.
 */
export function mergeFieldSettings(
  definitions: ParticipantFieldDefinition[],
  entries: ParticipantFieldSettingEntry[]
): ParticipantFieldWithSetting[] {
  const byCode = new Map(entries.map((entry) => [entry.code, entry]));
  return definitions
    .map((definition, index) => {
      const entry = byCode.get(definition.code);
      return {
        field: {
          ...definition,
          defaultLabel: definition.label,
          label: entry?.label || definition.label,
          state: effectiveFieldState(definition, entry?.state),
          position: entry ? entry.position : Number.MAX_SAFE_INTEGER
        },
        index
      };
    })
    .sort((a, b) => a.field.position - b.field.position || a.index - b.index)
    .map(({ field }) => field);
}

/**
 * The setting to store when the organiser saves Camp settings: duplicate
 * codes dropped (the first wins), positions renumbered in the posted order,
 * fixed states and "never required" enforced, and the stored entries of fields that are not known
 * now (a plugin switched off) kept after them.
 */
export function normaliseFieldSettingsForSave(
  posted: unknown,
  stored: unknown,
  definitions: ParticipantFieldDefinition[]
): ParticipantFieldSettingEntry[] {
  const known = new Map(definitions.map((definition) => [definition.code, definition]));
  const postedEntries = parseFieldSettings(posted)
    .filter((entry) => known.has(entry.code))
    .sort((a, b) => a.position - b.position);
  const result: ParticipantFieldSettingEntry[] = postedEntries.map((entry, index) => {
    const definition = known.get(entry.code)!;
    const label = entry.label && entry.label !== definition.label ? entry.label : null;
    return {
      code: entry.code,
      state: effectiveFieldState(definition, entry.state),
      label,
      position: index
    };
  });
  const savedCodes = new Set(result.map((entry) => entry.code));
  for (const entry of parseFieldSettings(stored)) {
    if (!known.has(entry.code) && !savedCodes.has(entry.code)) {
      savedCodes.add(entry.code);
      result.push({ ...entry, position: result.length });
    }
  }
  return result;
}

function isTrue(value: unknown): boolean {
  return value === true || value === 'true' || value === 1 || value === '1';
}

/**
 * Converts the setting from before #225: each configured field becomes
 * Optional or Required with its label and position; every other field is not
 * asked (no entry). The payer's national number is a checkout field, not a
 * participant field, and is dropped.
 */
export function convertLegacyFieldSettings(raw: unknown): ParticipantFieldSettingEntry[] {
  const parsed = parseJson(raw);
  const list = Array.isArray(parsed) ? parsed : [];
  const seen = new Set<string>();
  const result: ParticipantFieldSettingEntry[] = [];
  for (const item of list) {
    const code = typeof item?.code === 'string' ? item.code.trim() : '';
    if (!code || code === 'payer_national_number' || seen.has(code)) {
      continue;
    }
    seen.add(code);
    const label = typeof item.label === 'string' ? item.label.trim() : '';
    result.push({
      code,
      state: isTrue(item.required) ? 'required' : 'optional',
      label: label === '' ? null : label,
      position: result.length
    });
  }
  return result;
}
