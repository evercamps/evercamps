import { apiHandler, requireYear } from '../../lib/apiHandler.js';
import { exportBatch } from '../../services/fiscalAttest/batches.js';
import { requireFiscalData, writeAuditEntry } from '../../services/fiscalAuditLog.js';

// POST /api/fiscal-attests/export  { year, environment: 'test' | 'production' }  (admin, Fiscal data)
// Returns { xml, fileName, batchUuid, ficheCount }; 'test' (BELCOTST) changes nothing.
// The XML holds full national numbers, so every export is logged (#250).
export default apiHandler(async (request) => {
  const actor = await requireFiscalData(request);
  const year = requireYear(request.body?.year);
  const environment = request.body?.environment === 'production' ? 'production' : 'test';
  const result = await exportBatch(year, environment);
  await writeAuditEntry(actor, {
    action: 'belcotax_export',
    details: { year, environment, batchUuid: result.batchUuid, ficheCount: result.ficheCount }
  });
  return result;
});
