import { execute } from '@evershop/postgres-query-builder';

// Cancelled registration (GLOSSARY.md, #215): cancelling an order cancels its
// registrations instead of deleting them, so the order still shows who it was
// for. A cancelled registration no longer holds a place.
export default async (connection: any) => {
  await execute(
    connection,
    `ALTER TABLE "registration"
     ADD COLUMN IF NOT EXISTS "status" varchar NOT NULL DEFAULT 'active',
     ADD COLUMN IF NOT EXISTS "canceled_at" TIMESTAMP WITH TIME ZONE DEFAULT NULL`
  );
  await execute(
    connection,
    `ALTER TABLE "registration"
     DROP CONSTRAINT IF EXISTS "REGISTRATION_STATUS_CHECK"`
  );
  await execute(
    connection,
    `ALTER TABLE "registration"
     ADD CONSTRAINT "REGISTRATION_STATUS_CHECK"
     CHECK ("status" IN ('active', 'canceled'))`
  );
  await execute(
    connection,
    `CREATE INDEX IF NOT EXISTS "REGISTRATION_STATUS"
     ON "registration" ("status")`
  );
};
