import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  activeMembers,
  checkFiscalDataListChange,
  hasFiscalData,
  mayChangeFiscalDataList,
  nationalNumberChange,
  parseFiscalDataList
} from './fiscalData.js';

const admins = [
  { uuid: 'ann', active: true },
  { uuid: 'bob', active: true },
  { uuid: 'cas', active: false }
];

describe('parseFiscalDataList', () => {
  it('reads the stored JSON, without duplicates or blanks', () => {
    assert.deepEqual(parseFiscalDataList('["ann","ann"," ","bob"]'), ['ann', 'bob']);
    assert.deepEqual(parseFiscalDataList(['ann']), ['ann']);
  });

  it('is empty when never saved or damaged', () => {
    assert.deepEqual(parseFiscalDataList(null), []);
    assert.deepEqual(parseFiscalDataList(''), []);
    assert.deepEqual(parseFiscalDataList('{nope'), []);
    assert.deepEqual(parseFiscalDataList('{"a":1}'), []);
  });
});

describe('activeMembers / hasFiscalData', () => {
  it('ignores inactive and deleted admin users', () => {
    assert.deepEqual(activeMembers(['ann', 'cas', 'gone'], admins), ['ann']);
  });

  it('gives nobody Fiscal data while the list is empty', () => {
    assert.equal(hasFiscalData([], 'ann'), false);
    assert.equal(hasFiscalData(['ann'], 'ann'), true);
    assert.equal(hasFiscalData(['ann'], 'bob'), false);
    assert.equal(hasFiscalData(['ann'], null), false);
  });
});

describe('mayChangeFiscalDataList', () => {
  it('lets anyone change an empty list', () => {
    assert.equal(mayChangeFiscalDataList([], 'bob'), true);
  });

  it('lets only members change a list with members', () => {
    assert.equal(mayChangeFiscalDataList(['ann'], 'ann'), true);
    assert.equal(mayChangeFiscalDataList(['ann'], 'bob'), false);
    assert.equal(mayChangeFiscalDataList(['ann'], undefined), false);
  });
});

describe('checkFiscalDataListChange', () => {
  it('accepts the list sent back unchanged, from anyone', () => {
    assert.deepEqual(checkFiscalDataListChange({ saved: ['ann'], posted: ['ann'], admins, userUuid: 'bob' }), {
      ok: true,
      changed: false
    });
  });

  it('lets anyone add the first person', () => {
    const result = checkFiscalDataListChange({ saved: [], posted: ['bob'], admins, userUuid: 'bob' });
    assert.deepEqual(result, { ok: true, changed: true, list: ['bob'], added: ['bob'], removed: [] });
  });

  it('counts a list of only inactive admin users as empty', () => {
    const result = checkFiscalDataListChange({ saved: ['cas'], posted: ['bob'], admins, userUuid: 'bob' });
    assert.equal(result.ok, true);
  });

  it('refuses a change by a non-member', () => {
    const result = checkFiscalDataListChange({ saved: ['ann'], posted: ['ann', 'bob'], admins, userUuid: 'bob' });
    assert.equal(result.ok, false);
  });

  it('lets a member add and remove others', () => {
    const result = checkFiscalDataListChange({ saved: ['ann'], posted: ['bob'], admins, userUuid: 'ann' });
    assert.deepEqual(result, { ok: true, changed: true, list: ['bob'], added: ['bob'], removed: ['ann'] });
  });

  it('never leaves a list with members without one', () => {
    assert.equal(checkFiscalDataListChange({ saved: ['ann'], posted: [], admins, userUuid: 'ann' }).ok, false);
    assert.equal(checkFiscalDataListChange({ saved: ['ann'], posted: ['cas'], admins, userUuid: 'ann' }).ok, false);
  });

  it('refuses unknown admin users', () => {
    assert.equal(checkFiscalDataListChange({ saved: [], posted: ['zed'], admins, userUuid: 'ann' }).ok, false);
  });
});

describe('nationalNumberChange', () => {
  it('is nothing when the number stayed the same', () => {
    assert.equal(nationalNumberChange(null, null), null);
    assert.equal(nationalNumberChange('', null), null);
    assert.equal(nationalNumberChange('85073003328', '85073003328'), null);
  });

  it('is an edit when a number was added or replaced', () => {
    assert.equal(nationalNumberChange(null, '85073003328'), 'number_edited');
    assert.equal(nationalNumberChange('85073003328', '90010100123'), 'number_edited');
  });

  it('is a clear when the number was removed', () => {
    assert.equal(nationalNumberChange('85073003328', null), 'number_cleared');
  });
});
