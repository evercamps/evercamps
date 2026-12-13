import { execute } from '@evershop/postgres-query-builder';

// Why a registration was cancelled (#273, GLOSSARY "Cancelled registration"):
// a reason from a fixed list (camp/services/cancelReasons.ts), chosen by the
// organiser or `order_cancelled` when its order was cancelled, and an optional
// note.
export default async (connection: any) => {
  await execute(
    connection,
    `ALTER TABLE "registration"
     ADD COLUMN IF NOT EXISTS "cancel_reason" varchar DEFAULT NULL,
     ADD COLUMN IF NOT EXISTS "cancel_note" text DEFAULT NULL`
  );
};
