import { execute } from '@evershop/postgres-query-builder';

// Admin invitations (#243): an admin user is invited by email and sets their
// own password. The admin_user row is only created when the invitation is
// accepted, so every admin user keeps a password.
export default async (connection: any) => {
  await execute(
    connection,
    `CREATE TABLE IF NOT EXISTS "admin_user_invitation" (
    "admin_user_invitation_id" INT GENERATED ALWAYS AS IDENTITY (START WITH 1 INCREMENT BY 1) PRIMARY KEY,
    "uuid" UUID NOT NULL DEFAULT gen_random_uuid (),
    "email" varchar NOT NULL,
    "full_name" varchar NOT NULL,
    "token_hash" varchar NOT NULL,
    "invited_by" INT NULL REFERENCES "admin_user"("admin_user_id") ON DELETE SET NULL,
    "created_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "expires_at" TIMESTAMP WITH TIME ZONE NOT NULL,
    CONSTRAINT "ADMIN_USER_INVITATION_UUID_UNIQUE" UNIQUE ("uuid"),
    CONSTRAINT "ADMIN_USER_INVITATION_TOKEN_UNIQUE" UNIQUE ("token_hash")
  );`
  );

  await execute(
    connection,
    `CREATE UNIQUE INDEX IF NOT EXISTS "ADMIN_USER_INVITATION_EMAIL_UNIQUE"
    ON "admin_user_invitation" (LOWER("email"));`
  );
};
