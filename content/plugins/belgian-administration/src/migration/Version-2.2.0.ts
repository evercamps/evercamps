import { execute } from '@evershop/postgres-query-builder';

// Which income years had their national numbers cleared (#251, ADR-0012):
// payer rows, attest snapshots and stored Belcotax XML. Keeps the weekly
// job idempotent and feeds the summary of a closed year.
export default async (connection: any) => {
  await execute(
    connection,
    `CREATE TABLE IF NOT EXISTS "fiscal_attest_year_clearing" (
      "income_year" INT PRIMARY KEY,
      "cleared_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT CURRENT_TIMESTAMP,
      "payer_rows" INT NOT NULL DEFAULT 0,
      "fiches" INT NOT NULL DEFAULT 0,
      "batches" INT NOT NULL DEFAULT 0
    )`
  );
};
