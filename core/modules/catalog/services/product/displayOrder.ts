import {
  commit,
  PoolClient,
  rollback,
  startTransaction
} from '@evershop/postgres-query-builder';
import { getConnection } from '../../../../lib/postgres/connection.js';
import { camelCase } from '../../../../lib/util/camelCase.js';
import { getProductsBaseQuery } from '../getProductsBaseQuery.js';
import {
  breakTiesNewestFirst,
  orderByDisplayOrder
} from '../productSortOrder.js';

// The Display order page (ADR-0017): the organiser drags the products the
// storefront shows into place, and saving numbers them 10, 20, 30, ...

/** Steps between saved numbers, leaving room to slot a product in between by hand. */
export const DISPLAY_ORDER_STEP = 10;

/**
 * The products the storefront lists (enabled and visible, sold out or not),
 * in display order.
 */
export async function listDisplayOrderProducts(pool: any): Promise<any[]> {
  const query = getProductsBaseQuery();
  query.where('product.status', '=', true);
  query.andWhere('product.visibility', '=', true);
  breakTiesNewestFirst(query);
  orderByDisplayOrder(query);
  const rows = await query.execute(pool);
  return rows.map((row: any) => camelCase(row));
}

/** A posted order this page refuses: answered with a 400. */
export class DisplayOrderError extends Error {}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** Checks the posted order: a list of distinct product uuids. */
export function parseDisplayOrder(products: unknown): string[] {
  if (!Array.isArray(products) || products.length === 0) {
    throw new DisplayOrderError('Give the products in their new order');
  }
  if (!products.every((uuid) => typeof uuid === 'string' && UUID.test(uuid))) {
    throw new DisplayOrderError('Every product must be given by its uuid');
  }
  const uuids = products.map((uuid: string) => uuid.toLowerCase());
  if (new Set(uuids).size !== uuids.length) {
    throw new DisplayOrderError('A product can only be in the list once');
  }
  return uuids;
}

/**
 * Numbers the given products 10, 20, 30, ... in the order given. Products
 * that aren't in the list, such as disabled ones, keep their number.
 */
export async function saveDisplayOrder(products: unknown): Promise<void> {
  const uuids = parseDisplayOrder(products);
  const connection: PoolClient = await getConnection();
  await startTransaction(connection);
  try {
    const { rowCount } = await connection.query(
      `UPDATE "product"
          SET "display_order" = "ordered"."position" * $2
         FROM unnest($1::uuid[]) WITH ORDINALITY AS "ordered" ("uuid", "position")
        WHERE "product"."uuid" = "ordered"."uuid"`,
      [uuids, DISPLAY_ORDER_STEP]
    );
    if (rowCount !== uuids.length) {
      throw new DisplayOrderError('Some of these products no longer exist. Reload the page and try again.');
    }
    await commit(connection);
  } catch (e) {
    await rollback(connection);
    throw e;
  }
}
