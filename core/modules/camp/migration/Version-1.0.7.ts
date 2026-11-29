import { execute } from '@evershop/postgres-query-builder';

// A participant belongs to one customer, recognised by email (#216). Guests
// have no customer row, so the participant keeps the customer's email,
// trimmed and lower-cased. Participants of order-only (guest) customers are
// backfilled from their orders in oms Version-1.0.7, which runs after the
// order tables exist.
export default async (connection: any) => {
  await execute(
    connection,
    `ALTER TABLE "participant"
     ADD COLUMN IF NOT EXISTS "customer_email" varchar DEFAULT NULL`
  );
  await execute(
    connection,
    `UPDATE "participant" p
     SET "customer_email" = lower(btrim(c.email))
     FROM "customer" c
     WHERE c.customer_id = p.customer_id
       AND p.customer_email IS NULL`
  );
  await execute(
    connection,
    `CREATE INDEX IF NOT EXISTS "PARTICIPANT_CUSTOMER_EMAIL"
     ON "participant" ("customer_email")`
  );
  await execute(
    connection,
    `CREATE INDEX IF NOT EXISTS "FK_PARTICIPANT_CUSTOMER"
     ON "participant" ("customer_id")`
  );
};
