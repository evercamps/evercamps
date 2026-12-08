import { execute } from '@evershop/postgres-query-builder';

// Fewer copies of national numbers (#249, ADR-0012). An order line no longer
// keeps the payer's number: the attest reads it from the customer, or from
// the fiscal attest payer row once declared. Order lines no longer copy the
// child's number from the registration answers either, so copies left in
// their extra data are removed too.
export default async (connection: any) => {
  await execute(connection, `ALTER TABLE "order_item_registration" DROP COLUMN IF EXISTS "payer_national_number"`);
  await execute(
    connection,
    `UPDATE "order_item_registration"
     SET "extra_data" = ("extra_data"::jsonb - 'national_number' - 'payer_national_number')::json
     WHERE "extra_data" IS NOT NULL AND json_typeof("extra_data") = 'object'
       AND ("extra_data"::jsonb ? 'national_number' OR "extra_data"::jsonb ? 'payer_national_number')`
  );
};
