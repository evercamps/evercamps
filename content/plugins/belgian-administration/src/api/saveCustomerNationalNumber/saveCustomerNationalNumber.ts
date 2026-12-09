import { pool } from '../../core.js';
import { apiHandler } from '../../lib/apiHandler.js';
import { nationalNumberChange } from '../../lib/fiscalData.js';
import { isValidNationalNumber, normaliseNationalNumber } from '../../lib/nationalNumber.js';
import {
  nationalNumberEdit,
  readNationalNumber,
  sealNationalNumber,
  showNationalNumber
} from '../../lib/nationalNumberStore.js';
import { adminActor, writeAuditEntry } from '../../services/fiscalAuditLog.js';

// POST /api/customers/national-number  (admin)
// { customerUuid, nationalNumber }: the masked number sent back keeps the
// saved one, a typed number replaces it, empty removes it (#249). Answers
// with the number masked, never in full (ADR-0012). A change is written to
// the audit log (#250).
export default apiHandler(async (request) => {
  const { customerUuid, nationalNumber } = request.body || {};
  const actor = adminActor(request);
  const edit = nationalNumberEdit(nationalNumber);
  const current = await (pool as any).query(
    `SELECT customer_id, national_number FROM customer WHERE uuid::text = $1`,
    [String(customerUuid ?? '')]
  );
  if (current.rows.length === 0) {
    throw new Error('Customer not found');
  }
  const { customer_id: customerId, national_number: before } = current.rows[0];
  let stored = before;
  if (edit.action !== 'keep') {
    const digits = edit.action === 'set' ? normaliseNationalNumber(edit.value) : '';
    if (edit.action === 'set' && !isValidNationalNumber(digits)) {
      throw new Error('This is not a valid Belgian national number');
    }
    stored = sealNationalNumber(digits);
    await (pool as any).query(`UPDATE customer SET national_number = $1 WHERE customer_id = $2`, [
      stored,
      customerId
    ]);
    const change = nationalNumberChange(readNationalNumber(before), readNationalNumber(stored));
    if (change) {
      await writeAuditEntry(actor, { action: change, customerId, details: { via: 'customer' } });
    }
  }
  return { nationalNumber: showNationalNumber(stored), hasNationalNumber: !!stored };
});
