import type { SelectQuery } from '@evershop/postgres-query-builder';
import type { Pool } from 'pg';
import { getConfig } from '../../../../lib/util/getConfig.js';

// Stock of a product (#242, see GLOSSARY.md), computed by the product_stock
// database function (catalog migration Version-1.1.9). An expression the query
// builder accepts in orderBy; NULL (no stock) sorts last.
export const PRODUCT_STOCK = 'product_stock(product.product_id)';

// Whether the shop still offers a product: at least one of its variants is
// enabled and not past, the same variants as bookableVariants
// (ProductVariant.resolvers.ts). A full variant still counts.
export const PRODUCT_IS_OFFERED = `EXISTS (
  SELECT 1 FROM product_variant offered_variant
  WHERE offered_variant.product_id = product.product_id
    AND offered_variant.status = true
    AND NOT variant_is_past(offered_variant.product_variant_id)
)`;

// Whether an offered product isn't sold out (GLOSSARY "Sold out"). Needs
// product_inventory joined.
export const PRODUCT_HAS_PLACES = `(
  product_inventory.stock_availability = true
  AND (product_inventory.manage_stock = false OR ${PRODUCT_STOCK} > 0)
)`;

/** The stock of one product, or null when it does not manage its stock. */
export async function getProductStock(pool: Pool, productId: number): Promise<number | null> {
  const { rows } = await pool.query('SELECT product_stock($1) AS stock', [productId]);
  return rows[0]?.stock ?? null;
}

/**
 * How many a simple product still has left: the free seats of its default
 * variant, also when it does not manage its stock. The admin's Quantity field
 * shows it, and syncDefaultVariant saves it back.
 */
export async function getQuantityLeft(
  connection: Pick<Pool, 'query'>,
  productId: number
): Promise<number> {
  const { rows } = await connection.query(
    `SELECT GREATEST(ii.total_seats - COALESCE((
       SELECT SUM(r.seats_held) FROM inventory_reservation r
       WHERE r.inventory_item_id = ii.inventory_item_id AND r.expires_at IS NULL
     ), 0), 0)::INT AS qty
     FROM product_variant pv
     JOIN inventory_item ii ON ii.variant_id = pv.product_variant_id
     WHERE pv.product_id = $1 AND pv.is_default = true`,
    [productId]
  );
  return rows[0]?.qty ?? 0;
}

/** Whether customers can book (a variant of) the product right now. */
export async function isProductInStock(
  connection: Pick<Pool, 'query'>,
  productId: number
): Promise<boolean> {
  const { rows } = await connection.query(
    `SELECT (${PRODUCT_IS_OFFERED} AND ${PRODUCT_HAS_PLACES}) AS in_stock
     FROM product
     JOIN product_inventory ON product_inventory.product_inventory_product_id = product.product_id
     WHERE product.product_id = $1`,
    [productId]
  );
  return rows[0]?.in_stock === true;
}

/**
 * Keeps the products a storefront list shows: those still offered, and only
 * those not sold out when catalog.showOutOfStockProduct is false. The query
 * needs product and product_inventory.
 */
export function onlyListedProducts(query: SelectQuery): void {
  query.getWhere().addRaw('AND', PRODUCT_IS_OFFERED);
  if (!getConfig<boolean>('catalog.showOutOfStockProduct', true)) {
    query.getWhere().addRaw('AND', PRODUCT_HAS_PLACES);
  }
}
