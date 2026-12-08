import { pool } from '../../core.js';
import { apiHandler } from '../../lib/apiHandler.js';
import { isValidNationalNumber, normaliseNationalNumber } from '../../lib/nationalNumber.js';
import { nationalNumberEdit, sealNationalNumber, showNationalNumber } from '../../lib/nationalNumberStore.js';

// POST /api/customers/national-number  (admin)
// { customerUuid, nationalNumber }: the masked number sent back keeps the
// saved one, a typed number replaces it, empty removes it (#249). Answers
// with the number masked, never in full (ADR-0012).
export default apiHandler(async (request) => {
  const { customerUuid, nationalNumber } = request.body || {};
  const edit = nationalNumberEdit(nationalNumber);
  let result;
  if (edit.action === 'keep') {
    result = await (pool as any).query(`SELECT national_number FROM customer WHERE uuid::text = $1`, [
      String(customerUuid ?? '')
    ]);
  } else {
    const digits = edit.action === 'set' ? normaliseNationalNumber(edit.value) : '';
    if (edit.action === 'set' && !isValidNationalNumber(digits)) {
      throw new Error('This is not a valid Belgian national number');
    }
    result = await (pool as any).query(
      `UPDATE customer SET national_number = $1 WHERE uuid::text = $2 RETURNING national_number`,
      [sealNationalNumber(digits), String(customerUuid ?? '')]
    );
  }
  if (result.rows.length === 0) {
    throw new Error('Customer not found');
  }
  const stored = result.rows[0].national_number;
  return { nationalNumber: showNationalNumber(stored), hasNationalNumber: !!stored };
});
