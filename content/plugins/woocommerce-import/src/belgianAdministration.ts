// The national number check of the belgian-administration plugin (#226): one
// check for every place that reads a national number, also this import. Like
// core.ts reaches the compiled root dist/, this reaches that plugin's
// compiled dist/ (the same relative path from src/ and from dist/), so the
// belgian-administration plugin has to be compiled first; `npm run compile`
// compiles the plugins in alphabetical order. The module has no imports of
// its own, so loading it never starts anything of that plugin.
export {
  isValidNationalNumber,
  normaliseNationalNumber
} from '../../belgian-administration/dist/lib/nationalNumber.js';
