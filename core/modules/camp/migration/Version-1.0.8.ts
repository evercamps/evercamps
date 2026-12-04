import { execute } from '@evershop/postgres-query-builder';
import {
  convertLegacyFieldSettings,
  LEGACY_PARTICIPANT_FIELDS_SETTING,
  PARTICIPANT_FIELDS_SETTING
} from '../services/participantFields/settings.js';

// Participant fields have one definition (#225, ADR-0009):
// - participant_field: the fields the organiser creates on Camp settings;
// - participant.field_answers: the generic JSON store of answers, keyed by
//   field code, for fields without a dedicated column;
// - the old setting participant_checkout_fields (the configured fields only)
//   becomes participant_fields: each configured field Optional or Required
//   with its label and position, every other field Not asked, and the payer's
//   national number dropped (it is a checkout field).
export default async (connection: any) => {
  await execute(
    connection,
    `CREATE TABLE IF NOT EXISTS "participant_field" (
      "participant_field_id" INT GENERATED ALWAYS AS IDENTITY (START WITH 1 INCREMENT BY 1) PRIMARY KEY,
      "code" varchar NOT NULL,
      "label" varchar NOT NULL,
      "type" varchar NOT NULL,
      "options" jsonb DEFAULT NULL,
      "created_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT CURRENT_TIMESTAMP,
      CONSTRAINT "PARTICIPANT_FIELD_CODE_UNIQUE" UNIQUE ("code"),
      CONSTRAINT "PARTICIPANT_FIELD_TYPE_CHECK"
        CHECK ("type" IN ('text', 'long_text', 'date', 'choice', 'yes_no'))
    )`
  );
  await execute(
    connection,
    `ALTER TABLE "participant"
     ADD COLUMN IF NOT EXISTS "field_answers" jsonb NOT NULL DEFAULT '{}'::jsonb`
  );

  const { rows: settingTable } = await connection.query(`SELECT to_regclass('setting') AS name`);
  if (!settingTable[0]?.name) {
    return;
  }
  const { rows: current } = await connection.query(`SELECT 1 FROM "setting" WHERE "name" = $1`, [
    PARTICIPANT_FIELDS_SETTING
  ]);
  const { rows: legacy } = await connection.query(`SELECT "value" FROM "setting" WHERE "name" = $1`, [
    LEGACY_PARTICIPANT_FIELDS_SETTING
  ]);
  if (current.length === 0 && legacy.length > 0) {
    await connection.query(
      `INSERT INTO "setting" ("name", "value", "is_json") VALUES ($1, $2, TRUE)`,
      [PARTICIPANT_FIELDS_SETTING, JSON.stringify(convertLegacyFieldSettings(legacy[0].value))]
    );
  }
  await connection.query(`DELETE FROM "setting" WHERE "name" = $1`, [LEGACY_PARTICIPANT_FIELDS_SETTING]);
};
