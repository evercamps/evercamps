import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { NATIONAL_NUMBER_FIELD } from './nationalNumberField.js';

describe("the child's national number field", () => {
  it('is sensitive, so the registrations export never offers or accepts it (#228)', () => {
    assert.equal(NATIONAL_NUMBER_FIELD.code, 'national_number');
    assert.equal(NATIONAL_NUMBER_FIELD.sensitive, true);
  });
});
