import { execute } from '@evershop/postgres-query-builder';

// Audit log of national numbers (#250, ADR-0012): who exported, downloaded,
// edited or cleared them, when, and whose they were. Never the number
// itself. Rows point at the customer / participant, so the names shown are
// the current ones and anonymising them (#229) leaves no names behind.
export default async (connection: any) => {
  await execute(
    connection,
    `CREATE TABLE IF NOT EXISTS "fiscal_audit_log" (
      "fiscal_audit_log_id" INT GENERATED ALWAYS AS IDENTITY (START WITH 1 INCREMENT BY 1) PRIMARY KEY,
      "actor" VARCHAR(10) NOT NULL,            -- 'admin' | 'system'
      "admin_user_id" INT NULL REFERENCES "admin_user"("admin_user_id") ON DELETE SET NULL,
      "action" VARCHAR(40) NOT NULL,
      "customer_id" INT NULL REFERENCES "customer"("customer_id") ON DELETE SET NULL,
      "participant_id" INT NULL REFERENCES "participant"("participant_id") ON DELETE SET NULL,
      "details" JSONB NOT NULL DEFAULT '{}'::jsonb,
      "created_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT CURRENT_TIMESTAMP,
      CONSTRAINT "FISCAL_AUDIT_LOG_ACTOR" CHECK ("actor" IN ('admin', 'system'))
    )`
  );
  await execute(
    connection,
    `CREATE INDEX IF NOT EXISTS "FISCAL_AUDIT_LOG_CREATED_AT" ON "fiscal_audit_log" ("created_at" DESC)`
  );
  await execute(
    connection,
    `CREATE INDEX IF NOT EXISTS "FISCAL_AUDIT_LOG_CUSTOMER" ON "fiscal_audit_log" ("customer_id")`
  );
  await execute(
    connection,
    `CREATE INDEX IF NOT EXISTS "FISCAL_AUDIT_LOG_PARTICIPANT" ON "fiscal_audit_log" ("participant_id")`
  );
};
