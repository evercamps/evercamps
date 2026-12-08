// The national number check of the belgian-administration plugin (#226): one
// check for every place that reads a national number, also this import. Like
// core.ts reaches the compiled root dist/, this reaches that plugin's
// compiled dist/ (the same relative path from src/ and from dist/), so the
// belgian-administration plugin has to be compiled first; `npm run compile`
// compiles the plugins in alphabetical order. These modules import nothing
// of the rest of that plugin, so loading them never starts anything of it.
// Every national number this import stores goes through that plugin's store:
// encrypted (#248, belgian-administration ADR-0012).
export {
  isValidNationalNumber,
  normaliseNationalNumber
} from '../../belgian-administration/dist/lib/nationalNumber.js';
export { sealNationalNumber } from '../../belgian-administration/dist/lib/nationalNumberStore.js';
