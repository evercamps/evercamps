import { execute } from '@evershop/postgres-query-builder';
import type { PoolClient } from '@evershop/postgres-query-builder';

// A camp product that already existed in evercamps with the sku the import
// would give it (made by hand, with its own texts and pictures). The import
// adds the WooCommerce variations to it, but never overwrites its details
// (name, description, images, categories).
export default async (connection: PoolClient): Promise<void> => {
  await execute(
    connection,
    `ALTER TABLE "woocommerce_camp_product"
     ADD COLUMN IF NOT EXISTS "keep_product_details" BOOLEAN NOT NULL DEFAULT FALSE`
  );
};
