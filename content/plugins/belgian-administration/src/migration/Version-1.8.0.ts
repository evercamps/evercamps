import { execute } from '@evershop/postgres-query-builder';

// National numbers are always optional (#247): a child or payer without a
// Belgian national number leaves it empty, so the "not applicable" flags are
// no longer needed.
export default async (connection: any) => {
  await execute(connection, `ALTER TABLE "participant" DROP COLUMN IF EXISTS "national_number_not_applicable"`);
  await execute(connection, `ALTER TABLE "cart" DROP COLUMN IF EXISTS "payer_national_number_not_applicable"`);
};
