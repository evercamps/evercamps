import assert from 'node:assert/strict';
import { randomBytes } from 'node:crypto';
import { afterEach, describe, it } from 'node:test';
import {
  configureNationalNumberKeys,
  hideNationalNumber,
  isSealedNationalNumber,
  keysFromEnv,
  nationalNumberEdit,
  openNationalNumber,
  openText,
  sealNationalNumber,
  sealText,
  showNationalNumber
} from './nationalNumberStore.js';

// The national number store (#248): what is stored, what comes back.

const key1 = randomBytes(32).toString('base64');
const key2 = randomBytes(32).toString('base64');
const NUMBER = '85073003328';

function useEnv(env: Record<string, string>) {
  configureNationalNumberKeys(keysFromEnv(env));
}

afterEach(() => configureNationalNumberKeys(null));

describe('the national number store', () => {
  it('gives back the same digits it was given', () => {
    useEnv({ NATIONAL_NUMBER_KEY_CURRENT: '1', NATIONAL_NUMBER_KEY_1: key1 });
    const stored = sealNationalNumber(NUMBER)!;
    assert.ok(isSealedNationalNumber(stored));
    assert.ok(stored.startsWith('nn:v1:'));
    assert.ok(!stored.includes(NUMBER));
    assert.equal(openNationalNumber(stored), NUMBER);
  });

  it('encrypts the same number differently each time', () => {
    useEnv({ NATIONAL_NUMBER_KEY_CURRENT: '1', NATIONAL_NUMBER_KEY_1: key1 });
    assert.notEqual(sealNationalNumber(NUMBER), sealNationalNumber(NUMBER));
  });

  it('stores formatted input as the same digits', () => {
    useEnv({ NATIONAL_NUMBER_KEY_CURRENT: '1', NATIONAL_NUMBER_KEY_1: key1 });
    assert.equal(openNationalNumber(sealNationalNumber('85.07.30-033.28')), NUMBER);
    assert.equal(openNationalNumber(sealNationalNumber('85 07 30 033 28')), NUMBER);
  });

  it('stores nothing for an empty number and reads nothing back', () => {
    useEnv({ NATIONAL_NUMBER_KEY_CURRENT: '1', NATIONAL_NUMBER_KEY_1: key1 });
    assert.equal(sealNationalNumber(''), null);
    assert.equal(sealNationalNumber(null), null);
    assert.equal(openNationalNumber(null), '');
    assert.equal(openNationalNumber(''), '');
  });

  it('keeps an already encrypted value as it is', () => {
    useEnv({ NATIONAL_NUMBER_KEY_CURRENT: '1', NATIONAL_NUMBER_KEY_1: key1 });
    const stored = sealNationalNumber(NUMBER)!;
    assert.equal(sealNationalNumber(stored), stored);
  });

  it('still opens a value of an older key version after the current version changes', () => {
    useEnv({ NATIONAL_NUMBER_KEY_CURRENT: '1', NATIONAL_NUMBER_KEY_1: key1 });
    const old = sealNationalNumber(NUMBER)!;
    useEnv({ NATIONAL_NUMBER_KEY_CURRENT: '2', NATIONAL_NUMBER_KEY_1: key1, NATIONAL_NUMBER_KEY_2: key2 });
    assert.equal(openNationalNumber(old), NUMBER);
    assert.ok(sealNationalNumber(NUMBER)!.startsWith('nn:v2:'));
  });

  it('fails clearly with a wrong key, without repeating the number', () => {
    useEnv({ NATIONAL_NUMBER_KEY_CURRENT: '1', NATIONAL_NUMBER_KEY_1: key1 });
    const stored = sealNationalNumber(NUMBER)!;
    useEnv({ NATIONAL_NUMBER_KEY_CURRENT: '1', NATIONAL_NUMBER_KEY_1: key2 });
    assert.throws(
      () => openNationalNumber(stored),
      (e: Error) => /key is wrong/.test(e.message) && !e.message.includes(NUMBER)
    );
  });

  it('fails clearly when the key version of a value is no longer set', () => {
    useEnv({ NATIONAL_NUMBER_KEY_CURRENT: '1', NATIONAL_NUMBER_KEY_1: key1 });
    const stored = sealNationalNumber(NUMBER)!;
    useEnv({ NATIONAL_NUMBER_KEY_CURRENT: '2', NATIONAL_NUMBER_KEY_2: key2 });
    assert.throws(() => openNationalNumber(stored), /NATIONAL_NUMBER_KEY_1 is not set/);
  });

  it('refuses a value that is not encrypted', () => {
    useEnv({ NATIONAL_NUMBER_KEY_CURRENT: '1', NATIONAL_NUMBER_KEY_1: key1 });
    assert.throws(
      () => openNationalNumber(NUMBER),
      (e: Error) => /not encrypted/.test(e.message) && !e.message.includes(NUMBER)
    );
  });

  it('keeps texts and national numbers apart', () => {
    useEnv({ NATIONAL_NUMBER_KEY_CURRENT: '1', NATIONAL_NUMBER_KEY_1: key1 });
    const xml = `<Verzendingen><nr>${NUMBER}</nr></Verzendingen>`;
    const stored = sealText(xml)!;
    assert.ok(!stored.includes(NUMBER));
    assert.equal(openText(stored), xml);
    assert.equal(sealText(''), null);
    assert.equal(openText(null), null);
    assert.throws(() => openNationalNumber(stored), /not encrypted/);
  });
});

describe('the keys', () => {
  it('fail clearly when missing or malformed, without repeating the key', () => {
    assert.throws(() => keysFromEnv({}), /NATIONAL_NUMBER_KEY_CURRENT is not set/);
    assert.throws(
      () => keysFromEnv({ NATIONAL_NUMBER_KEY_CURRENT: '1' }),
      /NATIONAL_NUMBER_KEY_1 is not set/
    );
    assert.throws(
      () => keysFromEnv({ NATIONAL_NUMBER_KEY_CURRENT: '1', NATIONAL_NUMBER_KEY_1: 'short' }),
      (e: Error) => /32 bytes/.test(e.message) && !e.message.includes('short')
    );
    assert.throws(
      () => keysFromEnv({ NATIONAL_NUMBER_KEY_CURRENT: '1', NATIONAL_NUMBER_KEY_1: `${key1.slice(0, -2)}!!` }),
      /32 bytes/
    );
  });

  it('read every version next to the current one', () => {
    const keys = keysFromEnv({
      NATIONAL_NUMBER_KEY_CURRENT: '2',
      NATIONAL_NUMBER_KEY_1: key1,
      NATIONAL_NUMBER_KEY_2: key2,
      OTHER: 'x'
    });
    assert.equal(keys.current, '2');
    assert.deepEqual([...keys.keys.keys()].sort(), ['1', '2']);
  });
});

describe('masking', () => {
  it('shows only the birth date part', () => {
    assert.equal(hideNationalNumber(NUMBER), '85.07.30-***.**');
    assert.equal(hideNationalNumber('85.07.30-033.28'), '85.07.30-***.**');
    assert.equal(hideNationalNumber(''), '');
    assert.equal(hideNationalNumber('123'), '***');
  });

  it('shows a stored number masked, and nothing for no number', () => {
    useEnv({ NATIONAL_NUMBER_KEY_CURRENT: '1', NATIONAL_NUMBER_KEY_1: key1 });
    assert.equal(showNationalNumber(sealNationalNumber(NUMBER)), '85.07.30-***.**');
    assert.equal(showNationalNumber(null), null);
    assert.equal(showNationalNumber(''), null);
  });
});

describe('editing a saved number', () => {
  it('keeps it when the masked number is sent back, or nothing is posted', () => {
    assert.deepEqual(nationalNumberEdit('85.07.30-***.**'), { action: 'keep' });
    assert.deepEqual(nationalNumberEdit(undefined), { action: 'keep' });
    assert.deepEqual(nationalNumberEdit(null), { action: 'keep' });
  });

  it('removes it when the input is emptied', () => {
    assert.deepEqual(nationalNumberEdit(''), { action: 'clear' });
    assert.deepEqual(nationalNumberEdit('  '), { action: 'clear' });
  });

  it('replaces it with a typed number', () => {
    assert.deepEqual(nationalNumberEdit('85.07.30-033.28'), { action: 'set', value: '85.07.30-033.28' });
  });
});
