import { apiHandler } from '../../lib/apiHandler.js';
import { parseDecimal } from '../../lib/decimal.js';
import { saveAmountOverride } from '../../services/fiscalAttest/generateFiscalAttests.js';

// POST /api/fiscal-attests/amount  { registrationId, amount: number | string | null, note }  (admin)
export default apiHandler(async (request) => {
  const { registrationId, amount, note } = request.body || {};
  const value = amount === null || amount === undefined || String(amount).trim() === '' ? null : parseDecimal(amount);
  await saveAmountOverride(Number(registrationId), value, note ? String(note) : null);
});
