import { apiHandler, requireYear } from '../../lib/apiHandler.js';
import { maskNationalNumbers } from '../../lib/maskNationalNumbers.js';
import { previewCorrections } from '../../services/fiscalAttest/corrections.js';

// GET /api/fiscal-attests/corrections?year=2026  (admin)
// National numbers only masked (#249): the full ones stay in the shop.
export default apiHandler(async (request) =>
  maskNationalNumbers(await previewCorrections(requireYear(request.query.year)))
);
