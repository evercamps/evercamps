import { execute } from '@evershop/postgres-query-builder';

// National numbers are stored encrypted (#248, lib/nationalNumberStore.ts),
// which is longer than 11 digits. The other national number columns are
// already varchar without a length.
export default async (connection: any) => {
  await execute(connection, `ALTER TABLE "fiscal_attest_payer" ALTER COLUMN "national_number" TYPE TEXT`);
};
