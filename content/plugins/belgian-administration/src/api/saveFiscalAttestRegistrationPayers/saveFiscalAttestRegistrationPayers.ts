import { apiHandler } from '../../lib/apiHandler.js';
import { parseDecimal } from '../../lib/decimal.js';
import { saveRegistrationPayers } from '../../services/fiscalAttest/generateFiscalAttests.js';
import { adminActor } from '../../services/fiscalAuditLog.js';

// POST /api/fiscal-attests/payers  { registrationId, payers: PayerShare[] | null }  (admin)
// A payer's nationalNumber: masked (as sent) keeps it, typed digits replace
// it, empty removes it (#249). Edits and clears are logged (#250).
export default apiHandler(async (request) => {
  const { registrationId, payers } = request.body || {};
  await saveRegistrationPayers(
    Number(registrationId),
    Array.isArray(payers) && payers.length
      ? payers.map((payer) => ({ ...payer, sharePercent: parseDecimal(payer.sharePercent) }))
      : null,
    adminActor(request)
  );
});
