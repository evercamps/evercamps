import { execute } from '@evershop/postgres-query-builder';

// #240 / ADR-0013: a variant is named by its options, it has no title of its
// own any more. Titles typed by hand that differed from the options are lost;
// that was accepted.
export default async (connection: any) => {
  await execute(connection, `ALTER TABLE "product_variant" DROP COLUMN IF EXISTS "title"`);
};
