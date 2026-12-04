// No server imports here: also used by the React renderer.

/**
 * The Area core places for a participant field whose plugin draws the input
 * ("drawn by plugin"): `participantField_<code>`. Core draws nothing in it.
 */
export function participantFieldSlotId(code: string): string {
  return `participantField_${code}`;
}
