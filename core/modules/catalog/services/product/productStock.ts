import type { Pool } from 'pg';

// Stock of a product (#242, see GLOSSARY.md), computed by the product_stock
// database function (catalog migration Version-1.1.9). An expression the query
// builder accepts in orderBy; NULL (no stock) sorts last.
export const PRODUCT_STOCK = 'product_stock(product.product_id)';

/** The stock of one product, or null when it does not manage its stock. */
export async function getProductStock(pool: Pool, productId: number): Promise<number | null> {
  const { rows } = await pool.query('SELECT product_stock($1) AS stock', [productId]);
  return rows[0]?.stock ?? null;
}
