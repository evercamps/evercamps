import { describe, expect, it } from '@jest/globals';
import {
  buildExportableColumns,
  columnHeadings,
  defaultColumnKeys,
  fieldCodeOf,
  RegistrationExportError,
  registrationFieldCodeOf,
  selectColumns,
  splitFullName
} from '../../services/registrationExport/columns.js';

// The columns of the registrations export (#228): what is offered, in which
// order, and which requested keys are refused. The database side is covered
// by tests/db/registrationExport.test.ts.

const fields = [
  { code: 'birth_date', label: 'Geboortedatum' },
  { code: 'membership_number', label: 'Membership number (members only)' },
  { code: 'national_number', label: 'National number', sensitive: true },
  { code: 'allergies', label: 'Allergieën' }
];

describe('buildExportableColumns', () => {
  it('offers the groups in order, with participant fields headed by their label', () => {
    const columns = buildExportableColumns(fields, true);
    expect(columns.map((c) => c.key)).toEqual([
      'registration.id',
      'registration.product',
      'registration.variant',
      'participant.first_name',
      'participant.last_name',
      'field.birth_date',
      'field.membership_number',
      'field.allergies',
      'customer.first_name',
      'customer.last_name',
      'customer.email',
      'customer.phone',
      'customer.street',
      'customer.postcode',
      'customer.city',
      'customer.country',
      'order.number',
      'order.line_price',
      'order.payment_status'
    ]);
    expect(columns.find((c) => c.key === 'field.birth_date')).toEqual({
      key: 'field.birth_date',
      heading: 'Geboortedatum',
      group: 'participant_fields'
    });
  });

  it('never offers a sensitive field', () => {
    const keys = buildExportableColumns(fields, true).map((c) => c.key);
    expect(keys).not.toContain('field.national_number');
  });

  it('offers the membership number only while member prices are on', () => {
    expect(buildExportableColumns(fields, false).map((c) => c.key)).not.toContain('field.membership_number');
    expect(buildExportableColumns(fields, true).map((c) => c.key)).toContain('field.membership_number');
  });

  it('offers no checkout field', () => {
    const keys = buildExportableColumns(fields, true).map((c) => c.key);
    expect(keys.some((key) => key.includes('payer'))).toBe(false);
  });
});

describe('defaultColumnKeys', () => {
  it("ticks today's columns, with the membership number when member prices are on", () => {
    expect(defaultColumnKeys(false)).toEqual([
      'registration.id',
      'participant.first_name',
      'participant.last_name',
      'registration.product',
      'registration.variant'
    ]);
    expect(defaultColumnKeys(true)).toContain('field.membership_number');
  });
});

describe('selectColumns', () => {
  const exportable = buildExportableColumns(fields, true);

  it('returns the columns in export order, whatever order they were asked in', () => {
    const selected = selectColumns(exportable, ['order.number', 'field.allergies', 'registration.id', 'order.number']);
    expect(selected.map((c) => c.key)).toEqual(['registration.id', 'field.allergies', 'order.number']);
  });

  it('refuses a sensitive field, a checkout field and an unknown key', () => {
    expect(() => selectColumns(exportable, ['registration.id', 'field.national_number'])).toThrow(
      RegistrationExportError
    );
    expect(() => selectColumns(exportable, ['field.payer_national_number'])).toThrow(RegistrationExportError);
    expect(() => selectColumns(exportable, ['customer.password'])).toThrow(/customer\.password/);
  });

  it('refuses an empty choice', () => {
    expect(() => selectColumns(exportable, [])).toThrow(RegistrationExportError);
  });
});

describe('splitFullName / fieldCodeOf', () => {
  it('splits a full name on the first space', () => {
    expect(splitFullName(' An  Van Peeters ')).toEqual({ firstName: 'An', lastName: 'Van Peeters' });
    expect(splitFullName('Cher')).toEqual({ firstName: 'Cher', lastName: '' });
    expect(splitFullName(null)).toEqual({ firstName: '', lastName: '' });
  });

  it('reads the field code of a participant field key', () => {
    expect(fieldCodeOf('field.birth_date')).toBe('birth_date');
    expect(fieldCodeOf('registration.id')).toBeNull();
  });
});

describe('registration fields', () => {
  const exportable = buildExportableColumns(fields, true, [{ code: 'allergies_2', label: 'allergieën' }, { code: 'pickup', label: 'Pickup' }]);

  it('are their own group after the participant fields, not ticked the first time', () => {
    const keys = exportable.map((c) => c.key);
    expect(keys.slice(keys.indexOf('field.allergies'), keys.indexOf('customer.first_name'))).toEqual([
      'field.allergies',
      'registration_field.allergies_2',
      'registration_field.pickup'
    ]);
    expect(exportable.find((c) => c.key === 'registration_field.pickup')?.group).toBe('registration_fields');
    expect(defaultColumnKeys(true).some((key) => key.startsWith('registration_field.'))).toBe(false);
  });

  it('have a key that is never read as a participant field', () => {
    expect(fieldCodeOf('registration_field.pickup')).toBeNull();
    expect(registrationFieldCodeOf('registration_field.pickup')).toBe('pickup');
    expect(registrationFieldCodeOf('field.pickup')).toBeNull();
  });

  it('say so in the heading only when a chosen column has the same one', () => {
    const headings = (keys: string[]) => columnHeadings(selectColumns(exportable, keys));
    expect(headings(['field.allergies', 'registration_field.allergies_2', 'registration_field.pickup'])).toEqual([
      'Allergieën',
      'allergieën (registration)',
      'Pickup'
    ]);
    expect(headings(['registration_field.allergies_2'])).toEqual(['allergieën']);
  });
});
