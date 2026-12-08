import type { PoolClient } from '@evershop/postgres-query-builder';

/**
 * After-hook on core checkout `saveOrderItems(cart, orderId, connection, customer)`,
 * runs in the order's transaction.
 *
 * The payer's national number typed at checkout (cart.payer_national_number,
 * see PayerNationalNumber.tsx) is the order customer's own number: it
 * replaces the one saved on the customer. Left empty at checkout, the saved
 * number stays. The attest reads the payer's number from the customer, or
 * from the fiscal attest payer row once declared; order lines keep no copy
 * (#249, ADR-0012).
 *
 * Once the order is placed the cart keeps no national numbers: neither the
 * payer's nor the children's answers on its registrations (the participant
 * keeps the child's).
 */
export async function copyPayerNationalNumbers(
  _result: unknown,
  cart: { getData(key: string): any },
  _orderId: number,
  connection: PoolClient,
  customer?: { customerId: number | null }
): Promise<void> {
  const cartId = Number(cart.getData('cart_id'));
  // The order's customer: since #222 also a guest's (created at checkout).
  const customerId = Number(customer?.customerId ?? cart.getData('customer_id')) || null;

  const { rows } = await connection.query(`SELECT payer_national_number FROM cart WHERE cart_id = $1`, [cartId]);
  const checkoutNumber: string | null = rows[0]?.payer_national_number || null;
  if (checkoutNumber && customerId) {
    await connection.query(`UPDATE customer SET national_number = $1 WHERE customer_id = $2`, [
      checkoutNumber,
      customerId
    ]);
  }
  await clearCartNationalNumbers(connection, cartId);
}

/** The cart's payer number and its registrations' child numbers, removed. */
export async function clearCartNationalNumbers(connection: PoolClient, cartId: number): Promise<void> {
  await connection.query(`UPDATE cart SET payer_national_number = NULL WHERE cart_id = $1`, [cartId]);
  await connection.query(
    `UPDATE cart_item_registration cir
     SET extra_data = (cir.extra_data::jsonb - 'national_number')::json
     FROM cart_item ci
     WHERE ci.cart_item_id = cir.cart_item_id AND ci.cart_id = $1
       AND cir.extra_data IS NOT NULL AND json_typeof(cir.extra_data) = 'object'
       AND cir.extra_data::jsonb ? 'national_number'`,
    [cartId]
  );
}
