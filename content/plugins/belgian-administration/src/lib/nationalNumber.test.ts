import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  checkNationalNumber,
  compareWithBirthDate,
  formatNationalNumber,
  isTruthyFlag,
  isValidNationalNumber,
  maskNationalNumber,
  normaliseNationalNumber
} from './nationalNumber.js';

// Born 30-07-1985 and 01-05-2016
const BORN_1985 = '85073003328';
const BORN_2016 = '16050100178';

describe('checkNationalNumber', () => {
  it('accepts a number of someone born before 2000', () => {
    assert.deepEqual(checkNationalNumber(BORN_1985), {
      ok: true,
      digits: BORN_1985,
      problem: null,
      century: 1900,
      birthDate: '1985-07-30'
    });
  });

  it('accepts a number of someone born from 2000', () => {
    assert.deepEqual(checkNationalNumber(BORN_2016), {
      ok: true,
      digits: BORN_2016,
      problem: null,
      century: 2000,
      birthDate: '2016-05-01'
    });
  });

  it('rejects a wrong checksum', () => {
    assert.equal(checkNationalNumber('85073003329').problem, 'checksum');
    assert.equal(checkNationalNumber('16050100179').problem, 'checksum');
    assert.equal(isValidNationalNumber('85073003329'), false);
  });

  it('gives the same digits for formatted and spaced input', () => {
    for (const typed of ['85.07.30-033.28', '85 07 30 033 28', ' 850730-03328 ', BORN_1985]) {
      assert.equal(normaliseNationalNumber(typed), BORN_1985);
      assert.equal(checkNationalNumber(typed).ok, true);
    }
  });

  it('says a number with 10 digits is incomplete and one with 12 too long', () => {
    assert.equal(checkNationalNumber('8507300332').problem, 'incomplete');
    assert.equal(checkNationalNumber('850730033281').problem, 'too_long');
  });

  it('says nothing typed is empty', () => {
    assert.equal(checkNationalNumber('').problem, 'empty');
    assert.equal(checkNationalNumber('  .-').problem, 'empty');
    assert.equal(checkNationalNumber(null).problem, 'empty');
    assert.equal(checkNationalNumber(undefined).problem, 'empty');
  });

  it('accepts BIS numbers and unknown month/day without a birth date', () => {
    // BIS: month + 20
    assert.deepEqual(checkNationalNumber('85253003357'), {
      ok: true,
      digits: '85253003357',
      problem: null,
      century: 1900,
      birthDate: null
    });
    // Month and day 00
    const unknown = checkNationalNumber('85000003306');
    assert.equal(unknown.ok, true);
    assert.equal(unknown.birthDate, null);
    // Year, month and day 00, born from 2000
    const zero = checkNationalNumber('00000000128');
    assert.equal(zero.ok, true);
    assert.equal(zero.century, 2000);
    assert.equal(zero.birthDate, null);
  });
});

describe('maskNationalNumber', () => {
  it('fills in the mask from 1 to 11 digits', () => {
    const expected = [
      '',
      '8',
      '85',
      '85.0',
      '85.07',
      '85.07.3',
      '85.07.30',
      '85.07.30-0',
      '85.07.30-03',
      '85.07.30-033',
      '85.07.30-033.2',
      '85.07.30-033.28'
    ];
    expected.forEach((masked, length) => {
      assert.equal(maskNationalNumber(BORN_1985.slice(0, length)), masked, `${length} digits`);
    });
  });

  it('ignores a 12th digit and anything that is not a digit', () => {
    assert.equal(maskNationalNumber('850730033289'), '85.07.30-033.28');
    assert.equal(maskNationalNumber('85.07.30-033.28'), '85.07.30-033.28');
    assert.equal(maskNationalNumber('85a07'), '85.07');
  });
});

describe('formatNationalNumber', () => {
  it('formats 11 digits and leaves anything else as it is', () => {
    assert.equal(formatNationalNumber(BORN_1985), '85.07.30-033.28');
    assert.equal(formatNationalNumber('85 07 30 033 28'), '85.07.30-033.28');
    assert.equal(formatNationalNumber('8507'), '8507');
    assert.equal(formatNationalNumber(null), '');
  });
});

describe('compareWithBirthDate', () => {
  it('matches the birth date, typed or stored', () => {
    assert.equal(compareWithBirthDate(BORN_1985, '1985-07-30'), 'match');
    assert.equal(compareWithBirthDate(BORN_1985, '30-07-1985'), 'match');
    assert.equal(compareWithBirthDate(BORN_2016, '01-05-2016'), 'match');
  });

  it('notices another date', () => {
    assert.equal(compareWithBirthDate(BORN_1985, '1985-07-31'), 'mismatch');
    assert.equal(compareWithBirthDate(BORN_2016, '2016-04-01'), 'mismatch');
  });

  it('notices the other century', () => {
    assert.equal(compareWithBirthDate(BORN_2016, '1916-05-01'), 'other_century');
    // Valid for 1916 (other checksum)
    assert.equal(compareWithBirthDate('16050100149', '2016-05-01'), 'other_century');
  });

  it('has nothing to compare without both dates', () => {
    assert.equal(compareWithBirthDate(BORN_1985, ''), 'unknown');
    assert.equal(compareWithBirthDate(BORN_1985, null), 'unknown');
    assert.equal(compareWithBirthDate('85073003329', '1985-07-30'), 'unknown');
    assert.equal(compareWithBirthDate('85253003357', '1985-05-30'), 'unknown');
    assert.equal(compareWithBirthDate('8507300', '1985-07-30'), 'unknown');
  });
});

describe('isTruthyFlag', () => {
  it('reads a ticked checkbox in every way it is posted', () => {
    for (const value of [true, 1, '1', 'true', 'yes', 'on']) {
      assert.equal(isTruthyFlag(value), true, String(value));
    }
    for (const value of [false, 0, '0', '', 'no', null, undefined]) {
      assert.equal(isTruthyFlag(value), false, String(value));
    }
  });
});
