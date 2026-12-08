import { apiHandler, requireYear } from '../../lib/apiHandler.js';
import { maskNationalNumbers } from '../../lib/maskNationalNumbers.js';
import { previewFiscalAttests } from '../../services/fiscalAttest/generateFiscalAttests.js';

// GET /api/fiscal-attests/preview?year=2026  (admin)
// National numbers only masked (#249): the full ones stay in the shop.
export default apiHandler(async (request) =>
  maskNationalNumbers(await previewFiscalAttests(requireYear(request.query.year)))
);
