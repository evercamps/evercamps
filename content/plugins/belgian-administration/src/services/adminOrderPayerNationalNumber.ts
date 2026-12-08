import type { PoolClient } from '@evershop/postgres-query-builder';
import { pool } from '../core.js';
import {
  NATIONAL_NUMBER_PLACEHOLDER,
  isValidNationalNumber,
  normaliseNationalNumber
} from '../lib/nationalNumber.js';
import { readNationalNumber, sealNationalNumber } from '../lib/nationalNumberStore.js';

// The payer's national number as a checkout field of an order an organiser
// creates in the admin (core ADR-0010): asked once, optional, for camps
// eligible for a fiscal attest, so attests for admin orders know their payer.
// The number on file for the customer is never shown in full (only masked);
// left empty, that number is used. Saved on the admin cart row, from where
// copyPayerNationalNumbers (after saveOrderItems) puts it on the order's
// registrations, exactly as at checkout.

const FIELD = 'payer_national_number';

function masked(digits: string): string {
  return digits.length === 11
    ? `${digits.slice(0, 2)}.${digits.slice(2, 4)}.${digits.slice(4, 6)}-***.**`
    : '***';
}

async function customerNumber(connection: { query: PoolClient['query'] }, customerId: number | null) {
  if (!customerId) return null;
  const { rows } = await connection.query(`SELECT national_number FROM customer WHERE customer_id = $1`, [
    customerId
  ]);
  return readNationalNumber(rows[0]?.national_number);
}

/** Value processor `adminOrderCheckoutFields` */
export async function addAdminPayerNationalNumberField(
  fields: any[],
  context: { customerId?: number | null; productId?: number | null } = {}
): Promise<any[]> {
  if (context.productId) {
    const { rows } = await (pool as any).query(
      `SELECT 1 FROM product WHERE product_id = $1 AND fiscal_attest_eligible AND manage_registrations`,
      [context.productId]
    );
    if (rows.length === 0) {
      return fields;
    }
  }
  const onFile = await customerNumber(pool as any, context.customerId ?? null);
  return [
    ...fields,
    {
      code: FIELD,
      label: 'Payer national number (rijksregisternummer)',
      type: 'text',
      placeholder: NATIONAL_NUMBER_PLACEHOLDER,
      value: '',
      hint: onFile
        ? `On file: ${masked(onFile)}. Leave empty to use it, or type a new one.`
        : 'Needed for the fiscal attest. Can be added later.'
    }
  ];
}

/** After-hook on core `saveAdminOrderCheckoutFields(cartId, answers, context, connection)` */
export async function saveAdminPayerNationalNumber(
  _result: unknown,
  cartId: number,
  answers: Record<string, string>,
  context: { customerId?: number | null },
  connection: PoolClient
): Promise<void> {
  const typed = normaliseNationalNumber(answers?.[FIELD]);
  if (typed && !isValidNationalNumber(typed)) {
    // Never repeat the number in the message
    throw new Error('Payer national number: this is not a valid Belgian national number');
  }
  const number = typed || (await customerNumber(connection, context?.customerId ?? null));
  if (!number) {
    return;
  }
  await connection.query(`UPDATE cart SET payer_national_number = $1 WHERE cart_id = $2`, [
    sealNationalNumber(number),
    Number(cartId)
  ]);
}
