import { execute } from '@evershop/postgres-query-builder';

// Registration fields (GLOSSARY, ADR-0009): fields the organiser creates that
// are about one registration instead of the participant.
// - participant_field.subject: what an organiser field is about. One table,
//   so codes are unique across both kinds: a registration's answers in the
//   cart and on the order line are keyed by code.
// - registration.field_answers: the registration's current answers, as
//   participant.field_answers holds the participant's.
export default async (connection: any) => {
  await execute(
    connection,
    `ALTER TABLE "participant_field"
     ADD COLUMN IF NOT EXISTS "subject" varchar NOT NULL DEFAULT 'participant'`
  );
  await execute(
    connection,
    `ALTER TABLE "participant_field" DROP CONSTRAINT IF EXISTS "PARTICIPANT_FIELD_SUBJECT_CHECK"`
  );
  await execute(
    connection,
    `ALTER TABLE "participant_field"
     ADD CONSTRAINT "PARTICIPANT_FIELD_SUBJECT_CHECK" CHECK ("subject" IN ('participant', 'registration'))`
  );
  await execute(
    connection,
    `ALTER TABLE "registration"
     ADD COLUMN IF NOT EXISTS "field_answers" jsonb NOT NULL DEFAULT '{}'::jsonb`
  );
};
