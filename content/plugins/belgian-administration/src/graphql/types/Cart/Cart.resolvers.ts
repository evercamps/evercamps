import { pool } from '../../../core.js';
import { askPayerNationalNumber } from '../../../services/fiscalAttest/settings.js';
import { showNationalNumber } from '../../../lib/nationalNumberStore.js';

interface CartRow {
  cartId?: number;
}

async function cartRow(cartId?: number) {
  if (!cartId) {
    return null;
  }
  const result = await (pool as any).query(
    `SELECT payer_national_number FROM cart WHERE cart_id = $1`,
    [cartId]
  );
  return result.rows[0] ?? null;
}

export default {
  Cart: {
    // Masked only (#249): anyone with the cart id can ask for it
    payerNationalNumber: async (cart: CartRow) => showNationalNumber((await cartRow(cart.cartId))?.payer_national_number),
    hasPayerNationalNumber: async (cart: CartRow) => !!(await cartRow(cart.cartId))?.payer_national_number,
    needsPayerNationalNumber: async (cart: CartRow) => {
      if (!cart.cartId || !(await askPayerNationalNumber())) {
        return false;
      }
      const result = await (pool as any).query(
        `SELECT 1 FROM cart_item ci
         JOIN product p ON p.product_id = ci.product_id
         WHERE ci.cart_id = $1 AND p.fiscal_attest_eligible AND p.manage_registrations
         LIMIT 1`,
        [cart.cartId]
      );
      return result.rows.length > 0;
    }
  }
};
