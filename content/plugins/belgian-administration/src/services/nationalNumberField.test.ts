import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { createNationalNumberField, isAskedForTarget } from './nationalNumberField.js';
import { randomBytes } from 'node:crypto';
import { configureNationalNumberKeys, keysFromEnv } from '../lib/nationalNumberStore.js';

// The child's national number as a participant field (#226). Core's part
// (never required, empty answers skipped, storage) is tested
// in core/modules/camp/tests/unit/participantFields.test.ts; here: what this
// plugin's definition says.

const field = createNationalNumberField();
const validate = (value: string) => field.validate(value, { label: 'Rijksregisternummer kind' });

describe('the national number participant field', () => {
  it('is drawn by the plugin, stored in its own column, sensitive, and never required', () => {
    assert.equal(field.code, 'national_number');
    assert.equal(field.column, 'national_number');
    assert.equal(field.drawnByPlugin, true);
    assert.equal(field.sensitive, true);
    assert.equal(field.neverRequired, true);
    assert.equal('notApplicable' in field, false);
  });

  it('keeps a valid number as 11 digits, however it was typed', () => {
    assert.equal(validate('85.07.30-033.28'), '85073003328');
    assert.equal(validate('85 07 30 033 28'), '85073003328');
    assert.equal(validate('16050100178'), '16050100178');
  });

  it('rejects a wrong checksum or a wrong length, without repeating the number', () => {
    assert.throws(
      () => validate('85073003329'),
      /^Error: Rijksregisternummer kind: This national number is not correct\. Check for a typo\.$/
    );
    assert.throws(() => validate('8507300332'), /You entered 10\./);
    assert.throws(() => validate('850730033281'), /You entered 12\./);
    assert.throws(
      () => validate('85073003329'),
      (e: Error) => !e.message.includes('85073003329')
    );
  });

  it('translates its messages', () => {
    const translated = createNationalNumberField((text, values = {}) =>
      text === 'A national number has 11 digits. You entered ${count}.'
        ? `Een rijksregisternummer heeft 11 cijfers. Je gaf er ${values.count} in.`
        : text
    );
    assert.throws(() => translated.validate('8507', { label: 'RRN' }), /^Error: RRN: Een rijksregisternummer heeft 11 cijfers\. Je gaf er 4 in\.$/);
  });
});

describe('when the national number is asked', () => {
  it('only for products eligible for a fiscal attest', () => {
    assert.equal(isAskedForTarget({ product: { fiscal_attest_eligible: true } }), true);
    assert.equal(isAskedForTarget({ product: { fiscal_attest_eligible: false } }), false);
    assert.equal(isAskedForTarget({ product: { product_id: 1 } }), false);
    assert.equal(isAskedForTarget({ product: null }), false);
    assert.equal(field.condition({ product: { fiscal_attest_eligible: true } }), true);
  });

  it('always on screens that are not about one camp (admin participant, account page)', () => {
    assert.equal(isAskedForTarget(null), true);
  });
});

describe('how the national number is kept', () => {
  configureNationalNumberKeys(
    keysFromEnv({ NATIONAL_NUMBER_KEY_CURRENT: '1', NATIONAL_NUMBER_KEY_1: randomBytes(32).toString('base64') })
  );

  it('is encrypted by encode and only ever shown masked', () => {
    const stored = field.encode('85073003328');
    assert.match(stored, /^nn:v1:/);
    assert.ok(!stored.includes('85073003328'));
    assert.equal(field.display(stored), '85.07.30-***.**');
  });

  it('rejects the masked number when it is typed as a new one', () => {
    assert.throws(() => validate('85.07.30-***.**'), /11 digits/);
  });

  it('checks an already encrypted value as the digits it holds', () => {
    assert.equal(validate(field.encode('85073003328')), '85073003328');
    assert.throws(() => validate(field.encode('85073003329')), /not correct/);
  });
});
