import { execute } from '@evershop/postgres-query-builder';

// #261: a product's stock is the seats of its variants (product_stock).
// product_inventory.qty, the old counter per product, is no longer read, so
// it goes, with the trigger that lowered it on every order. Here and not in
// catalog: checkout creates the trigger, and migrates after catalog.
export default async (connection: any) => {
  await execute(
    connection,
    `DROP TRIGGER IF EXISTS "TRIGGER_AFTER_INSERT_ORDER_ITEM" ON "order_item"`
  );
  await execute(connection, `DROP FUNCTION IF EXISTS reduce_product_stock_when_order_placed()`);
  await execute(connection, `ALTER TABLE "product_inventory" DROP COLUMN IF EXISTS "qty"`);
};
