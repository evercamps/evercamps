import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { maskNationalNumbers } from './maskNationalNumbers.js';

// The fiscal attest preview leaves the shop with masked numbers only (#249).

describe('masking the national numbers in an admin answer', () => {
  it('masks every national number, at any depth, and says whether there is one', () => {
    const preview = {
      year: 2026,
      attests: [
        {
          child: { firstName: 'Lou', nationalNumber: '16040100123' },
          payer: { fullName: 'An', nationalNumber: null, sharePercent: 100 }
        }
      ],
      registrations: [{ payers: [{ fullName: 'Bo', nationalNumber: '85073003328' }] }]
    };
    assert.deepEqual(maskNationalNumbers(preview), {
      year: 2026,
      attests: [
        {
          child: { firstName: 'Lou', nationalNumber: '16.04.01-***.**', hasNationalNumber: true },
          payer: { fullName: 'An', nationalNumber: null, hasNationalNumber: false, sharePercent: 100 }
        }
      ],
      registrations: [{ payers: [{ fullName: 'Bo', nationalNumber: '85.07.30-***.**', hasNationalNumber: true }] }]
    });
  });

  it('leaves everything else as it is', () => {
    assert.deepEqual(maskNationalNumbers({ count: 3, names: ['a'], none: null }), { count: 3, names: ['a'], none: null });
    assert.equal(maskNationalNumbers(null), null);
  });
});
