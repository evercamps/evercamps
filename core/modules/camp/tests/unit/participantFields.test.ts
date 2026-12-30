import { beforeEach, describe, expect, it, jest } from '@jest/globals';
import type { ParticipantFieldDefinition } from '../../services/participantFields/definitions.js';

// The participant field service (#225, ADR-0009): which fields are asked for
// a product/variant, and which answers are accepted, rejected or normalised.
// Settings and organiser fields are faked; plugin fields are registered
// through the `participantFields` value processor, as a plugin would.

const settings: Record<string, unknown> = {};
jest.unstable_mockModule('../../../setting/services/setting.js', () => ({
  getSetting: async (name: string, defaultValue: unknown) =>
    name in settings ? settings[name] : defaultValue,
  refreshSetting: async () => {}
}));

// Never reach a database from a unit test.
jest.unstable_mockModule('../../../../lib/postgres/connection.js', () => ({
  pool: {},
  getConnection: async () => {
    throw new Error('no database in unit tests');
  }
}));

let organiserFields: ParticipantFieldDefinition[] = [];
let registrationFields: ParticipantFieldDefinition[] = [];
jest.unstable_mockModule('../../services/participantFields/organiserFields.js', () => ({
  loadOrganiserFields: async (_connection: unknown, subject = 'participant') =>
    subject === 'registration' ? registrationFields : organiserFields
}));

const { addProcessor } = await import('../../../../lib/util/registry.js');

// A fake plugin, registered once like a bootstrap would.
addProcessor<ParticipantFieldDefinition[]>('participantFields', (fields) => [
  ...fields,
  {
    code: 'shirt_size',
    label: 'Shirt size',
    type: 'text',
    // Asked only for products with a shirt
    condition: (target) => !target || target.product?.has_shirt === true,
    validate: (value) => {
      if (!['S', 'M', 'L'].includes(value.toUpperCase())) {
        throw new Error('Shirt size: choose S, M or L');
      }
      return value.toUpperCase();
    }
  },
  {
    code: 'passport',
    label: 'Passport',
    type: 'text',
    drawnByPlugin: true,
    column: 'passport'
  },
  // A field that is never required (Not asked or Optional only)
  {
    code: 'tax_id',
    label: 'Tax id',
    type: 'text',
    drawnByPlugin: true,
    column: 'tax_id',
    neverRequired: true,
    validate: (value) => {
      if (!/^\d+$/.test(value.replace(/\D/g, ''))) {
        throw new Error('Tax id: digits only');
      }
      return value.replace(/\D/g, '');
    }
  },
  // A hidden field kept encoded (as a plugin would encrypt and mask it)
  {
    code: 'locker_code',
    label: 'Locker code',
    type: 'text',
    column: 'locker_code',
    validate: (value) => {
      if (!/^(enc:)?\d+$/.test(value.replace(/[\s-]/g, ''))) {
        throw new Error('Locker code: digits only');
      }
      return value.replace(/^enc:/, '').replace(/\D/g, '');
    },
    encode: (value) => `enc:${value}`,
    display: (stored) => `${stored.replace(/^enc:/, '').slice(0, 2)}**`
  },
  // A duplicate code is ignored: the first registration wins
  { code: 'birth_date', label: 'Another birth date', type: 'text' }
]);

const {
  fieldsToAsk,
  fieldsWithAnswers,
  collectAnswers,
  collectEditedAnswers,
  listParticipantFields,
  listRegistrationFields,
  registrationFieldsToAsk
} = await import(
  '../../services/participantFields/fieldService.js'
);
const { convertLegacyFieldSettings, normaliseFieldSettingsForSave, parseFieldSettings } = await import(
  '../../services/participantFields/settings.js'
);
const { codeFromLabel, uniqueCodeFromLabel, normaliseOrganiserFieldInput } = await import(
  '../../services/participantFields/organiserFieldInput.js'
);
const { readParticipantAnswers, readStoredAnswers, displayAnswers, answersForOrderLine, withoutAnswers } = await import(
  '../../services/participantFields/storage.js'
);
const { splitRegistrationAnswers } = await import('../../services/participantFields/registrationAnswers.js');
const { canSeeAnswers } = await import('../../services/participantFields/answerAccess.js');

const camp = { product: { product_id: 1, has_shirt: false }, variant: { product_variant_id: 10, member_price: null } };
const shirtCamp = { product: { product_id: 2, has_shirt: true }, variant: { product_variant_id: 20, member_price: null } };
const memberCamp = { product: { product_id: 3 }, variant: { product_variant_id: 30, member_price: '210.0000' } };

function setFields(entries: { code: string; state: string; label?: string; position?: number }[]) {
  settings.participant_fields = JSON.stringify(entries.map((entry, index) => ({ position: index, ...entry })));
}

beforeEach(() => {
  for (const key of Object.keys(settings)) {
    delete settings[key];
  }
  organiserFields = [];
  registrationFields = [];
});

describe('fieldsToAsk', () => {
  it('leaves out Not asked fields and fields without a setting', async () => {
    setFields([
      { code: 'birth_date', state: 'not_asked' },
      { code: 'shirt_size', state: 'optional' }
    ]);
    expect((await fieldsToAsk(shirtCamp)).map((f) => f.code)).toEqual(['shirt_size']);
  });

  it('gives Optional and Required fields in position order with their label override', async () => {
    setFields([
      { code: 'shirt_size', state: 'required', position: 2 },
      { code: 'birth_date', state: 'optional', label: 'Geboortedatum', position: 1 }
    ]);
    expect(await fieldsToAsk(shirtCamp)).toEqual([
      expect.objectContaining({ code: 'birth_date', label: 'Geboortedatum', type: 'date', required: false }),
      expect.objectContaining({ code: 'shirt_size', label: 'Shirt size', required: true })
    ]);
  });

  it('applies a condition: hidden for one product, shown for another', async () => {
    setFields([{ code: 'shirt_size', state: 'optional' }]);
    expect(await fieldsToAsk(camp)).toEqual([]);
    expect((await fieldsToAsk(shirtCamp)).map((f) => f.code)).toEqual(['shirt_size']);
  });

  it('asks the membership number only with member prices on and a member price on the variant', async () => {
    expect((await fieldsToAsk(memberCamp)).map((f) => f.code)).toEqual([]);
    settings.memberPricesEnabled = '1';
    expect(await fieldsToAsk(memberCamp)).toEqual([
      expect.objectContaining({ code: 'membership_number', required: false })
    ]);
    expect(await fieldsToAsk(camp)).toEqual([]);
  });

  it('keeps the membership number optional, whatever the setting says, but takes its label and position', async () => {
    settings.memberPricesEnabled = '1';
    setFields([
      { code: 'membership_number', state: 'required', label: 'Lidnummer' },
      { code: 'birth_date', state: 'optional' }
    ]);
    expect(await fieldsToAsk(memberCamp)).toEqual([
      expect.objectContaining({ code: 'membership_number', label: 'Lidnummer', required: false }),
      expect.objectContaining({ code: 'birth_date' })
    ]);
  });

  it('passes "drawn by plugin" through', async () => {
    setFields([{ code: 'passport', state: 'optional' }, { code: 'birth_date', state: 'optional' }]);
    expect(await fieldsToAsk(camp)).toEqual([
      expect.objectContaining({ code: 'passport', drawnByPlugin: true }),
      expect.objectContaining({ code: 'birth_date', drawnByPlugin: false })
    ]);
  });

  it('includes organiser fields with their type and options', async () => {
    organiserFields = [
      { code: 'can_swim', label: 'Can swim', type: 'yes_no', source: 'organiser' },
      { code: 'menu', label: 'Menu', type: 'choice', options: ['Veggie', 'Meat'], source: 'organiser' }
    ];
    setFields([{ code: 'menu', state: 'required' }, { code: 'can_swim', state: 'optional' }]);
    expect(await fieldsToAsk(camp)).toEqual([
      expect.objectContaining({ code: 'menu', type: 'choice', options: ['Veggie', 'Meat'], required: true }),
      expect.objectContaining({ code: 'can_swim', type: 'yes_no' })
    ]);
  });

  it('ignores a second definition with the same code', async () => {
    const fields = await listParticipantFields();
    expect(fields.filter((f) => f.code === 'birth_date')).toHaveLength(1);
    expect(fields.find((f) => f.code === 'birth_date')?.type).toBe('date');
  });
});

describe('collectAnswers', () => {
  it('rejects a missing required answer with the field label', async () => {
    setFields([{ code: 'birth_date', state: 'required', label: 'Geboortedatum' }]);
    await expect(collectAnswers({ first_name: 'Emma' }, camp)).rejects.toThrow('Geboortedatum is required');
    await expect(collectAnswers({ birth_date: '   ' }, camp)).rejects.toThrow('Geboortedatum is required');
  });

  it('skips an empty optional answer', async () => {
    setFields([{ code: 'birth_date', state: 'optional' }]);
    expect(await collectAnswers({ birth_date: '' }, camp)).toEqual({});
  });

  it("runs a field's own validation on its value only, rejecting or normalising it", async () => {
    setFields([
      { code: 'shirt_size', state: 'optional' },
      { code: 'birth_date', state: 'optional' }
    ]);
    expect(await collectAnswers({ shirt_size: ' m ', birth_date: '2016-04-01' }, shirtCamp)).toEqual({
      shirt_size: 'M',
      birth_date: '2016-04-01'
    });
    await expect(collectAnswers({ shirt_size: 'XXL' }, shirtCamp)).rejects.toThrow('Shirt size: choose S, M or L');
  });

  it('checks organiser types: date, choice list and yes/no', async () => {
    organiserFields = [
      { code: 'arrival', label: 'Arrival', type: 'date', source: 'organiser' },
      { code: 'menu', label: 'Menu', type: 'choice', options: ['Veggie', 'Meat'], source: 'organiser' },
      { code: 'can_swim', label: 'Can swim', type: 'yes_no', source: 'organiser' },
      { code: 'allergies', label: 'Allergies', type: 'long_text', source: 'organiser' }
    ];
    setFields([
      { code: 'arrival', state: 'optional' },
      { code: 'menu', state: 'optional' },
      { code: 'can_swim', state: 'optional' },
      { code: 'allergies', state: 'optional' }
    ]);
    await expect(collectAnswers({ arrival: '2026-02-30' }, camp)).rejects.toThrow('Arrival: enter a valid date');
    await expect(collectAnswers({ arrival: '30-02-2026' }, camp)).rejects.toThrow('Arrival: enter a valid date (DD-MM-YYYY)');
    await expect(collectAnswers({ arrival: '2026' }, camp)).rejects.toThrow('Arrival: enter a valid date');
    // Typed day first (the input shows DD-MM-YYYY), stored as YYYY-MM-DD
    expect(await collectAnswers({ arrival: '01-02-2026' }, camp)).toEqual({ arrival: '2026-02-01' });
    expect(await collectAnswers({ arrival: '1/2/2026' }, camp)).toEqual({ arrival: '2026-02-01' });
    await expect(collectAnswers({ menu: 'Fish' }, camp)).rejects.toThrow('Menu: choose one of the options');
    await expect(collectAnswers({ can_swim: 'maybe' }, camp)).rejects.toThrow('Can swim: answer yes or no');
    expect(
      await collectAnswers(
        { arrival: '2026-02-28', menu: 'Veggie', can_swim: 'true', allergies: 'Nuts\nGluten' },
        camp
      )
    ).toEqual({ arrival: '2026-02-28', menu: 'Veggie', can_swim: 'yes', allergies: 'Nuts\nGluten' });
    expect(await collectAnswers({ can_swim: false }, camp)).toEqual({ can_swim: 'no' });
  });

  it('rejects a birth date in the future', async () => {
    setFields([{ code: 'birth_date', state: 'optional', label: 'Geboortedatum' }]);
    const nextYear = new Date().getFullYear() + 1;
    await expect(collectAnswers({ birth_date: `01-01-${nextYear}` }, camp)).rejects.toThrow(
      "Geboortedatum can't be in the future"
    );
    expect(await collectAnswers({ birth_date: '14-03-2014' }, camp)).toEqual({ birth_date: '2014-03-14' });
  });

  it('ignores answers for fields that are not asked', async () => {
    setFields([
      { code: 'birth_date', state: 'not_asked' },
      { code: 'shirt_size', state: 'optional' }
    ]);
    expect(
      await collectAnswers({ birth_date: '2016-04-01', shirt_size: 'S', payer_national_number: '1' }, camp)
    ).toEqual({});
  });

  it('keeps a membership number only while it is asked', async () => {
    settings.memberPricesEnabled = '1';
    expect(await collectAnswers({ membership_number: ' WWSV-12 ' }, memberCamp)).toEqual({
      membership_number: 'WWSV-12'
    });
    settings.memberPricesEnabled = '0';
    expect(await collectAnswers({ membership_number: 'WWSV-12' }, memberCamp)).toEqual({});
  });

  it('reads extra data given as a JSON string', async () => {
    setFields([{ code: 'birth_date', state: 'optional' }]);
    expect(await collectAnswers('{"birth_date":"2016-04-01"}', camp)).toEqual({ birth_date: '2016-04-01' });
  });

  it("doesn't enforce required when asked not to (admin)", async () => {
    setFields([{ code: 'birth_date', state: 'required' }]);
    expect(await collectAnswers({}, camp, { enforceRequired: false })).toEqual({});
  });
});

describe('collectEditedAnswers (admin participant, account page)', () => {
  it('takes posted asked fields, clears empty ones (also required ones) and ignores what was not posted', async () => {
    setFields([
      { code: 'birth_date', state: 'required' },
      { code: 'shirt_size', state: 'optional' }
    ]);
    expect(await collectEditedAnswers({ birth_date: '', shirt_size: 'l' })).toEqual({
      birth_date: null,
      shirt_size: 'L'
    });
    expect(await collectEditedAnswers({ first_name: 'Emma' })).toEqual({});
  });

  it('accepts a not asked field only when it already has an answer', async () => {
    setFields([{ code: 'birth_date', state: 'not_asked' }]);
    expect(await collectEditedAnswers({ birth_date: '2016-04-01' })).toEqual({});
    expect(await collectEditedAnswers({ birth_date: '2016-04-01' }, { answeredCodes: ['birth_date'] })).toEqual({
      birth_date: '2016-04-01'
    });
  });

  it('checks required only when asked to', async () => {
    setFields([{ code: 'birth_date', state: 'required' }]);
    await expect(collectEditedAnswers({ birth_date: '' }, { enforceRequired: true })).rejects.toThrow(
      'Date of Birth is required'
    );
  });
});

describe('Camp settings of the participant fields', () => {
  const definitions = [
    { code: 'birth_date', label: 'Date of Birth', type: 'date' as const },
    { code: 'membership_number', label: 'Membership', type: 'text' as const, fixedState: 'optional' as const },
    { code: 'allergies', label: 'Allergies', type: 'long_text' as const }
  ];

  it('drops duplicate codes, renumbers positions and enforces fixed states', () => {
    expect(
      normaliseFieldSettingsForSave(
        [
          { code: 'allergies', state: 'required', label: 'Allergieën', position: '3' },
          { code: 'birth_date', state: 'optional', label: 'Date of Birth', position: '1' },
          { code: 'birth_date', state: 'required', position: '2' },
          { code: 'membership_number', state: 'required', position: '0' }
        ],
        null,
        definitions
      )
    ).toEqual([
      { code: 'membership_number', state: 'optional', label: null, position: 0 },
      { code: 'birth_date', state: 'optional', label: null, position: 1 },
      { code: 'allergies', state: 'required', label: 'Allergieën', position: 2 }
    ]);
  });

  it('keeps the entries of fields from an inactive plugin when saving', () => {
    const stored = JSON.stringify([
      { code: 'national_number', state: 'required', label: 'Rijksregisternummer', position: 0 },
      { code: 'birth_date', state: 'required', position: 1 }
    ]);
    const saved = normaliseFieldSettingsForSave([{ code: 'birth_date', state: 'optional', position: 0 }], stored, definitions);
    expect(saved).toEqual([
      { code: 'birth_date', state: 'optional', label: null, position: 0 },
      { code: 'national_number', state: 'required', label: 'Rijksregisternummer', position: 1 }
    ]);
  });

  it("doesn't offer fields of an inactive plugin, but restores their state when it's back", async () => {
    settings.participant_fields = JSON.stringify([
      { code: 'not_registered_now', state: 'required', position: 0 },
      { code: 'birth_date', state: 'optional', position: 1 }
    ]);
    expect((await listParticipantFields()).map((f) => f.code)).not.toContain('not_registered_now');
    expect(parseFieldSettings(settings.participant_fields)[0]).toEqual(
      expect.objectContaining({ code: 'not_registered_now', state: 'required' })
    );
  });

  it('reads a setting posted as an object keyed by index (form serialisation)', () => {
    expect(
      parseFieldSettings({ 0: { code: 'birth_date', state: 'required', position: '0' }, 1: { code: 'x', state: 'bogus' } })
    ).toEqual([
      { code: 'birth_date', state: 'required', label: null, position: 0 },
      { code: 'x', state: 'not_asked', label: null, position: 1 }
    ]);
  });

  it('converts the old setting: configured fields become Optional or Required, payer national number dropped', () => {
    expect(
      convertLegacyFieldSettings(
        JSON.stringify([
          { code: 'national_number', label: 'Rijksregisternummer kind', type: 'text', required: true },
          { code: 'payer_national_number', label: 'Rijksregisternummer ouder', type: 'text', required: true },
          { code: 'birth_date', label: 'Geboortedatum', type: 'date', required: false, useForUniqueness: true }
        ])
      )
    ).toEqual([
      { code: 'national_number', state: 'required', label: 'Rijksregisternummer kind', position: 0 },
      { code: 'birth_date', state: 'optional', label: 'Geboortedatum', position: 1 }
    ]);
    expect(convertLegacyFieldSettings(null)).toEqual([]);
    expect(convertLegacyFieldSettings('not json')).toEqual([]);
  });
});

describe('organiser fields', () => {
  it('makes a code from the label, unique among the taken codes', () => {
    expect(codeFromLabel('Allergieën & dieet')).toBe('allergieen_dieet');
    expect(codeFromLabel('12 jaar?')).toBe('field_12_jaar');
    expect(codeFromLabel('!!!')).toBe('field');
    expect(uniqueCodeFromLabel('Birth date', ['birth_date'])).toBe('birth_date_2');
    expect(uniqueCodeFromLabel('First name', [])).toBe('first_name_2');
  });

  it('needs a label, a type and options for a choice list', () => {
    expect(() => normaliseOrganiserFieldInput({ label: ' ', type: 'text' })).toThrow('Enter a label');
    expect(() => normaliseOrganiserFieldInput({ label: 'Menu', type: 'number' })).toThrow('Choose a type');
    expect(() => normaliseOrganiserFieldInput({ label: 'Menu', type: 'choice', options: '\n ' })).toThrow(
      'at least one option'
    );
    expect(normaliseOrganiserFieldInput({ label: ' Menu ', type: 'choice', options: 'Veggie\nMeat\nVeggie\n' })).toEqual({
      label: 'Menu',
      type: 'choice',
      options: ['Veggie', 'Meat']
    });
  });
});

describe('readParticipantAnswers', () => {
  it('reads columns and the JSON store, dates as YYYY-MM-DD', () => {
    const definitions: ParticipantFieldDefinition[] = [
      { code: 'birth_date', label: 'Date of Birth', type: 'date', column: 'birth_date' },
      { code: 'allergies', label: 'Allergies', type: 'long_text' },
      { code: 'can_swim', label: 'Can swim', type: 'yes_no' }
    ];
    expect(
      readParticipantAnswers(
        { birth_date: new Date(2016, 3, 1), field_answers: { allergies: 'Nuts', other: 'x', can_swim: '' } },
        definitions
      )
    ).toEqual({ birth_date: '2016-04-01', allergies: 'Nuts' });
  });
});

describe('a field that is never required', () => {
  it('is asked as optional when the stored setting says required', async () => {
    setFields([{ code: 'tax_id', state: 'required' }]);
    expect(await fieldsToAsk(camp)).toEqual([expect.objectContaining({ code: 'tax_id', required: false })]);
  });

  it('accepts an empty answer and still checks a typed one', async () => {
    setFields([{ code: 'tax_id', state: 'required' }]);
    expect(await collectAnswers({ tax_id: '' }, camp)).toEqual({});
    expect(await collectAnswers({ tax_id: '12-3' }, camp)).toEqual({ tax_id: '123' });
    await expect(collectAnswers({ tax_id: 'abc' }, camp)).rejects.toThrow('Tax id: digits only');
  });

  it('is saved as optional when Required is posted', () => {
    const definitions = [{ code: 'tax_id', label: 'Tax id', type: 'text' as const, neverRequired: true }];
    expect(
      normaliseFieldSettingsForSave(
        [
          { code: 'tax_id', state: 'required', position: 0 }
        ],
        null,
        definitions
      )
    ).toEqual([{ code: 'tax_id', state: 'optional', label: null, position: 0 }]);
    expect(
      normaliseFieldSettingsForSave([{ code: 'tax_id', state: 'not_asked', position: 0 }], null, definitions)
    ).toEqual([{ code: 'tax_id', state: 'not_asked', label: null, position: 0 }]);
  });
});

describe('a hidden field', () => {
  it('keeps the checked answer through its encode', async () => {
    setFields([{ code: 'locker_code', state: 'optional' }]);
    expect(await collectAnswers({ locker_code: '12-34' }, camp)).toEqual({ locker_code: 'enc:1234' });
    expect(await collectAnswers({ locker_code: '' }, camp)).toEqual({});
    expect(await collectEditedAnswers({ locker_code: '12 34' })).toEqual({ locker_code: 'enc:1234' });
  });

  it('shows a kept answer through its display, never the kept answer', async () => {
    const definitions = await listParticipantFields();
    expect(readParticipantAnswers({ locker_code: 'enc:1234' }, definitions)).toEqual({ locker_code: '12**' });
    expect(readStoredAnswers({ locker_code: 'enc:1234' }, definitions)).toEqual({ locker_code: 'enc:1234' });
    expect(
      displayAnswers({ locker_code: 'enc:1234', shirt_size: 'M', unknown: 'enc:x' }, definitions)
    ).toEqual({ locker_code: '12**', shirt_size: 'M', unknown: 'enc:x' });
  });

  it('keeps an edited answer posted back as shown, clears it when empty', async () => {
    setFields([{ code: 'locker_code', state: 'optional' }]);
    const shownAnswers = { locker_code: '12**' };
    expect(await collectEditedAnswers({ locker_code: '12**' }, { shownAnswers })).toEqual({});
    expect(await collectEditedAnswers({ locker_code: '' }, { shownAnswers })).toEqual({ locker_code: null });
    expect(await collectEditedAnswers({ locker_code: '5678' }, { shownAnswers })).toEqual({
      locker_code: 'enc:5678'
    });
  });

  it("keeps a registration's answer on cart edit when it is sent back as shown", async () => {
    setFields([{ code: 'locker_code', state: 'optional' }]);
    const kept = { locker_code: 'enc:1234' };
    expect(await collectAnswers({ locker_code: '12**' }, camp, { kept })).toEqual({ locker_code: 'enc:1234' });
    expect(await collectAnswers({ locker_code: '5678' }, camp, { kept })).toEqual({ locker_code: 'enc:5678' });
    expect(await collectAnswers({ locker_code: '' }, camp, { kept })).toEqual({});
  });

  it('never leaves a hidden field in the participant data', async () => {
    const definitions = await listParticipantFields();
    expect(
      await withoutAnswers({ first_name: 'Lou', locker_code: '12**' }, {}, definitions)
    ).toEqual({ first_name: 'Lou' });
  });
});

describe('answers on an order line', () => {
  it('leaves out the answers of fields with their own column', async () => {
    const definitions = await listParticipantFields();
    expect(
      answersForOrderLine(
        { birth_date: '2016-04-01', locker_code: 'enc:1234', shirt_size: 'M', unknown: 'x' },
        definitions
      )
    ).toEqual({ shirt_size: 'M', unknown: 'x' });
  });
});

// Registration fields (GLOSSARY): about one registration, not the participant
describe('registration fields', () => {
  const remarks: ParticipantFieldDefinition = {
    code: 'remarks_2',
    label: 'Remarks',
    type: 'long_text',
    source: 'organiser'
  };
  const pickup: ParticipantFieldDefinition = { code: 'pickup', label: 'Pickup', type: 'yes_no', source: 'organiser' };

  function setRegistrationFields(entries: { code: string; state: string }[]) {
    settings.registration_fields = JSON.stringify(entries.map((entry, position) => ({ position, ...entry })));
  }

  beforeEach(() => {
    organiserFields = [{ code: 'remarks', label: 'Remarks', type: 'long_text', source: 'organiser' }];
    registrationFields = [remarks, pickup];
    setFields([{ code: 'remarks', state: 'optional' }]);
    setRegistrationFields([
      { code: 'pickup', state: 'required' },
      { code: 'remarks_2', state: 'optional' }
    ]);
  });

  it('are asked in their own order and never listed as participant fields', async () => {
    expect((await registrationFieldsToAsk()).map((f) => [f.code, f.required])).toEqual([
      ['pickup', true],
      ['remarks_2', false]
    ]);
    expect((await fieldsToAsk(camp)).map((f) => f.code)).toEqual(['remarks']);
    expect((await listParticipantFields()).map((f) => f.code)).not.toContain('pickup');
  });

  it('are not asked without a setting', async () => {
    delete settings.registration_fields;
    expect(await registrationFieldsToAsk()).toEqual([]);
  });

  it('are collected together with the participant fields when registering', async () => {
    expect(await collectAnswers({ remarks: 'Nuts', remarks_2: 'Arrives late', pickup: '1' }, camp)).toEqual({
      remarks: 'Nuts',
      remarks_2: 'Arrives late',
      pickup: 'yes'
    });
    await expect(collectAnswers({ remarks: 'Nuts' }, camp)).rejects.toThrow('Pickup is required');
    expect(await collectAnswers({ remarks: 'Nuts' }, camp, { enforceRequired: false })).toEqual({ remarks: 'Nuts' });
  });

  it("are kept apart from the participant's answers", () => {
    expect(
      splitRegistrationAnswers({ remarks: 'Nuts', remarks_2: 'Arrives late', pickup: '' }, registrationFields)
    ).toEqual({ registration: { remarks_2: 'Arrives late' }, participant: { remarks: 'Nuts' } });
  });

  it('stay on the order line copy', async () => {
    expect(answersForOrderLine({ remarks_2: 'Arrives late', birth_date: '2016-04-01' }, await listParticipantFields()))
      .toEqual({ remarks_2: 'Arrives late' });
  });

  it("can't be posted as an edit of the participant", async () => {
    expect(await collectEditedAnswers({ remarks: 'Milk', remarks_2: 'Leaves early' })).toEqual({ remarks: 'Milk' });
  });

  it('are edited per registration: nothing required, empty clears, not asked only while answered', async () => {
    setRegistrationFields([
      { code: 'pickup', state: 'required' },
      { code: 'remarks_2', state: 'not_asked' }
    ]);
    const fields = await listRegistrationFields();
    expect(await collectEditedAnswers({ pickup: '', remarks_2: 'x', remarks: 'x' }, { fields })).toEqual({ pickup: null });
    expect(
      await collectEditedAnswers({ remarks_2: 'x' }, { fields, shownAnswers: { remarks_2: 'Arrives late' } })
    ).toEqual({ remarks_2: 'x' });
    expect((await fieldsWithAnswers({}, fields)).map((f) => f.code)).toEqual(['pickup']);
    expect((await fieldsWithAnswers({ remarks_2: 'x' }, fields)).map((f) => [f.code, f.asked, f.value])).toEqual([
      ['pickup', true, null],
      ['remarks_2', false, 'x']
    ]);
  });

  it("are shown to an admin user or the participant's own customer only", () => {
    expect(canSeeAnswers(5, { user: { id: 1 } })).toBe(true);
    expect(canSeeAnswers(5, { customer: { customer_id: 5 } })).toBe(true);
    expect(canSeeAnswers(5, { customer: { customer_id: 6 } })).toBe(false);
    expect(canSeeAnswers(null, { customer: null })).toBe(false);
    expect(canSeeAnswers(5, {})).toBe(false);
  });
});
