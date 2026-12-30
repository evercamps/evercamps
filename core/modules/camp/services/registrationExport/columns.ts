import { MEMBERSHIP_NUMBER_FIELD } from '../membership.js';
import type { ParticipantFieldWithSetting } from '../participantFields/settings.js';

// The columns of the registrations export (#228): which ones are offered, in
// which groups and order, and which requested keys are accepted. Pure: the
// field definitions and the member prices switch are passed in.
//
// A participant field column exists for every defined field that is not a
// sensitive field (GLOSSARY.md), whatever its Camp settings state, headed with
// its label (the organiser's override included). The membership number only
// while member prices are on. Checkout fields are never a column.
// Registration fields have their own group and key prefix.

export const EXPORT_GROUPS = ['registration', 'participant', 'participant_fields', 'registration_fields', 'customer', 'order'] as const;
export type ExportGroup = (typeof EXPORT_GROUPS)[number];

export interface ExportColumn {
  // Stable key, e.g. 'participant.first_name' or 'field.birth_date'
  key: string;
  heading: string;
  group: ExportGroup;
}

// The key prefix of a participant field column, followed by the field code
export const FIELD_KEY_PREFIX = 'field.';
// The same for a registration field column
export const REGISTRATION_FIELD_KEY_PREFIX = 'registration_field.';

const BEFORE_FIELDS: ExportColumn[] = [
  { key: 'registration.id', heading: 'ID', group: 'registration' },
  { key: 'registration.product', heading: 'Product', group: 'registration' },
  { key: 'registration.variant', heading: 'Variant', group: 'registration' },
  { key: 'participant.first_name', heading: 'First name', group: 'participant' },
  { key: 'participant.last_name', heading: 'Last name', group: 'participant' }
];

const AFTER_FIELDS: ExportColumn[] = [
  { key: 'customer.first_name', heading: 'Customer first name', group: 'customer' },
  { key: 'customer.last_name', heading: 'Customer last name', group: 'customer' },
  { key: 'customer.email', heading: 'Customer email', group: 'customer' },
  { key: 'customer.phone', heading: 'Phone number', group: 'customer' },
  { key: 'customer.street', heading: 'Street', group: 'customer' },
  { key: 'customer.postcode', heading: 'Postcode', group: 'customer' },
  { key: 'customer.city', heading: 'City', group: 'customer' },
  { key: 'customer.country', heading: 'Country', group: 'customer' },
  { key: 'order.number', heading: 'Order number', group: 'order' },
  { key: 'order.line_price', heading: 'Line price', group: 'order' },
  { key: 'order.payment_status', heading: 'Payment status', group: 'order' }
];

/** The columns ticked the first time: today's export. */
export function defaultColumnKeys(memberPricesOn: boolean): string[] {
  return [
    'registration.id',
    'participant.first_name',
    'participant.last_name',
    'registration.product',
    'registration.variant',
    ...(memberPricesOn ? [fieldKey(MEMBERSHIP_NUMBER_FIELD)] : [])
  ];
}

export function fieldKey(code: string): string {
  return `${FIELD_KEY_PREFIX}${code}`;
}

/** The field code of a participant field column key, or null. */
export function fieldCodeOf(key: string): string | null {
  return key.startsWith(FIELD_KEY_PREFIX) ? key.slice(FIELD_KEY_PREFIX.length) : null;
}

/** The field code of a registration field column key, or null. */
export function registrationFieldCodeOf(key: string): string | null {
  return key.startsWith(REGISTRATION_FIELD_KEY_PREFIX) ? key.slice(REGISTRATION_FIELD_KEY_PREFIX.length) : null;
}

/**
 * Every column to offer, in export order. `fields` are the participant
 * fields with their Camp settings, in position order (listParticipantFields);
 * `registrationFields` the registration fields (listRegistrationFields).
 */
export function buildExportableColumns(
  fields: Pick<ParticipantFieldWithSetting, 'code' | 'label' | 'sensitive'>[],
  memberPricesOn: boolean,
  registrationFields: Pick<ParticipantFieldWithSetting, 'code' | 'label'>[] = []
): ExportColumn[] {
  const fieldColumns: ExportColumn[] = fields
    .filter((field) => field.sensitive !== true)
    .filter((field) => memberPricesOn || field.code !== MEMBERSHIP_NUMBER_FIELD)
    .map((field) => ({ key: fieldKey(field.code), heading: field.label, group: 'participant_fields' }));
  const registrationFieldColumns: ExportColumn[] = registrationFields.map((field) => ({
    key: `${REGISTRATION_FIELD_KEY_PREFIX}${field.code}`,
    heading: field.label,
    group: 'registration_fields'
  }));
  return [...BEFORE_FIELDS, ...fieldColumns, ...registrationFieldColumns, ...AFTER_FIELDS];
}

/**
 * The headings of the chosen columns. A registration field may have the same
 * label as a participant field ("Remarks"): when both are chosen, the
 * registration field's heading says so.
 */
export function columnHeadings(columns: ExportColumn[]): string[] {
  const normalised = (heading: string) => heading.trim().toLowerCase();
  const others = new Set(
    columns.filter((column) => column.group !== 'registration_fields').map((column) => normalised(column.heading))
  );
  return columns.map((column) =>
    column.group === 'registration_fields' && others.has(normalised(column.heading))
      ? `${column.heading} (registration)`
      : column.heading
  );
}

export class RegistrationExportError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'RegistrationExportError';
  }
}

/**
 * The requested columns, in export order whatever the order asked. A key that
 * is not offered (unknown, a sensitive field, a checkout field) is refused,
 * so the rule doesn't depend on the dialog hiding it. Duplicates count once.
 */
export function selectColumns(exportable: ExportColumn[], keys: string[]): ExportColumn[] {
  const requested = new Set((keys ?? []).map((key) => String(key)));
  const offered = new Set(exportable.map((column) => column.key));
  const refused = [...requested].filter((key) => !offered.has(key));
  if (refused.length > 0) {
    throw new RegistrationExportError(`These columns can't be exported: ${refused.join(', ')}`);
  }
  if (requested.size === 0) {
    throw new RegistrationExportError('Choose at least one column to export');
  }
  return exportable.filter((column) => requested.has(column.key));
}

/**
 * A customer's full name as first and last name: the customer only keeps a
 * full name ("first last", as the admin and checkout store it), so the first
 * word is the first name and the rest the last name.
 */
export function splitFullName(fullName: string | null | undefined): { firstName: string; lastName: string } {
  const words = String(fullName ?? '').trim().split(/\s+/).filter(Boolean);
  if (words.length === 0) {
    return { firstName: '', lastName: '' };
  }
  return { firstName: words[0], lastName: words.slice(1).join(' ') };
}
