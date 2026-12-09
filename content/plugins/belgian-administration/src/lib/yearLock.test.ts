import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { brusselsYear, isYearLocked, keepFromYear, lastLockedYear, lockedFrom } from './yearLock.js';

// When an income year is locked (#251).

describe('year lock', () => {
  it('uses the year in Brussels, not in UTC', () => {
    // 23:30 UTC on 31 Dec is already 1 Jan in Brussels (UTC+1)
    assert.equal(brusselsYear(new Date('2025-12-31T23:30:00Z')), 2026);
    assert.equal(brusselsYear(new Date('2025-12-31T22:59:59Z')), 2025);
  });

  it('locks income year Y at midnight Brussels time on 1 January of Y+2', () => {
    assert.equal(isYearLocked(2024, new Date('2025-12-31T22:59:59Z')), false);
    assert.equal(isYearLocked(2024, new Date('2025-12-31T23:00:00Z')), true);
    assert.equal(lockedFrom(2024), '2026-01-01');
  });

  it('never locks the current or previous year', () => {
    const now = new Date('2026-06-15T12:00:00Z');
    assert.equal(isYearLocked(2026, now), false);
    assert.equal(isYearLocked(2025, now), false);
    assert.equal(isYearLocked(2024, now), true);
    assert.equal(lastLockedYear(now), 2024);
  });

  it('keeps national numbers of people with a camp in the previous year or later', () => {
    assert.equal(keepFromYear(new Date('2026-06-15T12:00:00Z')), 2025);
  });
});
