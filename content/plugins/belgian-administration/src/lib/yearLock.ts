// When an income year is locked (#251, ADR-0012). The attests of year Y are
// given out in Y+1; from 1 January of Y+2 (Brussels time) the year can no
// longer be generated, corrected, exported or downloaded, and the weekly job
// clears its national numbers. A national number of a participant or
// customer is only kept while they have a camp in the previous year or
// later. No core imports, so it can be unit tested.

const TIME_ZONE = 'Europe/Brussels';

/** The calendar year in Brussels at this moment. */
export function brusselsYear(now: Date = new Date()): number {
  const year = new Intl.DateTimeFormat('en-GB', { timeZone: TIME_ZONE, year: 'numeric' }).format(now);
  return parseInt(year, 10);
}

/** The first day (YYYY-MM-DD, Brussels) on which this income year is locked. */
export function lockedFrom(year: number): string {
  return `${year + 2}-01-01`;
}

/** Whether this income year is locked at this moment. */
export function isYearLocked(year: number, now: Date = new Date()): boolean {
  return brusselsYear(now) >= year + 2;
}

/** The latest income year that is locked at this moment. */
export function lastLockedYear(now: Date = new Date()): number {
  return brusselsYear(now) - 2;
}

/**
 * The first camp year that keeps a national number: a participant or
 * customer without a camp in this year or later loses theirs.
 */
export function keepFromYear(now: Date = new Date()): number {
  return brusselsYear(now) - 1;
}

/** The message for an action refused on a locked year. */
export function lockedYearMessage(year: number): string {
  return `${year} is closed: its attests were given out and its national numbers are cleared from ${lockedFrom(year)}`;
}
