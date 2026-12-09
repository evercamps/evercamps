import { apiHandler, requireYear } from '../../lib/apiHandler.js';
import { commitCorrections } from '../../services/fiscalAttest/corrections.js';
import { requireFiscalData } from '../../services/fiscalAuditLog.js';

// POST /api/fiscal-attests/corrections  { year }  (admin, Fiscal data)
// Not logged itself: it answers counts only; the numbers leave with the
// export and downloads, which are (#250).
export default apiHandler(async (request) => {
  await requireFiscalData(request);
  return commitCorrections(requireYear(request.body?.year));
});
