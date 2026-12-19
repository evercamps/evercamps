import { execute } from '@evershop/postgres-query-builder';

// ADR-0017: one display order for all products. Every product, new and
// existing, starts at 10; ties show newest first, so the storefront keeps its
// old newest-first order until an organiser changes a number.
export default async (connection: any) => {
  await execute(
    connection,
    `ALTER TABLE "product"
      ADD COLUMN IF NOT EXISTS "display_order" INT NOT NULL DEFAULT 10
      CONSTRAINT "PRODUCT_DISPLAY_ORDER_NOT_NEGATIVE" CHECK ("display_order" >= 0)`
  );
};
