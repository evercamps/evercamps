import { apiHandler } from '../../lib/apiHandler.js';
import { saveRegistrationPayers } from '../../services/fiscalAttest/generateFiscalAttests.js';

// POST /api/fiscal-attests/payers  { registrationId, payers: PayerShare[] | null }  (admin)
// A payer's nationalNumber: masked (as sent) keeps it, typed digits replace
// it, empty removes it (#249).
export default apiHandler(async (request) => {
  const { registrationId, payers } = request.body || {};
  await saveRegistrationPayers(Number(registrationId), Array.isArray(payers) && payers.length ? payers : null);
});
