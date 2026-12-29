/** A number typed in a text box; a decimal comma is fine. NaN when it isn't a number. */
export function parseDecimal(value: unknown): number {
  return Number(String(value ?? '').trim().replace(',', '.'));
}
