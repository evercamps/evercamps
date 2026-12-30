import assert from 'node:assert/strict';
import { test } from 'node:test';
import { parseDecimal } from './decimal.js';

test('reads a decimal comma or point', () => {
  assert.equal(parseDecimal('12,50'), 12.5);
  assert.equal(parseDecimal(' 12.50 '), 12.5);
  assert.equal(parseDecimal(33.33), 33.33);
});

test('refuses text that is not one number', () => {
  assert.ok(Number.isNaN(parseDecimal('abc')));
  assert.ok(Number.isNaN(parseDecimal('1.234,56')));
});
