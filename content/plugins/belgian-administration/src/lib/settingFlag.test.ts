import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { isOnUnlessSwitchedOff } from './settingFlag.js';

describe('isOnUnlessSwitchedOff', () => {
  it('is on when the setting was never saved', () => {
    assert.equal(isOnUnlessSwitchedOff(undefined), true);
    assert.equal(isOnUnlessSwitchedOff(null), true);
    assert.equal(isOnUnlessSwitchedOff(''), true);
  });

  it('is on when switched on', () => {
    assert.equal(isOnUnlessSwitchedOff(1), true);
    assert.equal(isOnUnlessSwitchedOff('1'), true);
    assert.equal(isOnUnlessSwitchedOff(true), true);
  });

  it('is off when switched off', () => {
    assert.equal(isOnUnlessSwitchedOff(0), false);
    assert.equal(isOnUnlessSwitchedOff('0'), false);
    assert.equal(isOnUnlessSwitchedOff(false), false);
    assert.equal(isOnUnlessSwitchedOff('false'), false);
  });
});
