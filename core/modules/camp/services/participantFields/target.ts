import type { ParticipantFieldTarget } from './definitions.js';
import type { Queryable } from './organiserFields.js';

/**
 * The product and variant rows a participant is registered for: the given
 * variant, or the product's default variant when none is given (as the cart
 * does).
 */
export async function loadFieldTarget(
  connection: unknown,
  { productId, variantId }: { productId?: number | string | null; variantId?: number | string | null }
): Promise<ParticipantFieldTarget> {
  const db = connection as Queryable;
  let variant: Record<string, any> | null = null;
  if (variantId !== undefined && variantId !== null && variantId !== '') {
    const { rows } = await db.query(`SELECT * FROM product_variant WHERE product_variant_id = $1`, [
      Number(variantId)
    ]);
    variant = rows[0] ?? null;
  } else if (productId !== undefined && productId !== null && productId !== '') {
    const { rows } = await db.query(
      `SELECT * FROM product_variant WHERE product_id = $1 AND is_default = true LIMIT 1`,
      [Number(productId)]
    );
    variant = rows[0] ?? null;
  }
  const id = variant?.product_id ?? productId;
  let product: Record<string, any> | null = null;
  if (id !== undefined && id !== null && id !== '') {
    const { rows } = await db.query(`SELECT * FROM product WHERE product_id = $1`, [Number(id)]);
    product = rows[0] ?? null;
  }
  return { product, variant };
}
