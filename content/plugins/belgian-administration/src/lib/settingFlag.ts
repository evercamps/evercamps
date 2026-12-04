/**
 * A yes/no setting that is on unless explicitly switched off: a setting that
 * was never saved (null/undefined/'') counts as on. Core's Toggle posts 0 / 1.
 */
export function isOnUnlessSwitchedOff(raw: unknown): boolean {
  const value = String(raw ?? '').trim().toLowerCase();
  return !(value === '0' || value === 'false');
}
