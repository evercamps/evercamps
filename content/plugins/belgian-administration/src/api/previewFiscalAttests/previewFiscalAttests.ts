import { apiHandler, requireYear } from '../../lib/apiHandler.js';
import { maskNationalNumbers } from '../../lib/maskNationalNumbers.js';
import { isYearLocked, lockedFrom } from '../../lib/yearLock.js';
import { previewFiscalAttests } from '../../services/fiscalAttest/generateFiscalAttests.js';

// GET /api/fiscal-attests/preview?year=2026  (admin)
// National numbers only masked (#249): the full ones stay in the shop.
// A closed year (#251) has nothing left to generate: only { closed }.
export default apiHandler(async (request) => {
  const year = requireYear(request.query.year);
  if (isYearLocked(year)) {
    return { year, closed: { lockedFrom: lockedFrom(year) } };
  }
  return maskNationalNumbers(await previewFiscalAttests(year));
});
