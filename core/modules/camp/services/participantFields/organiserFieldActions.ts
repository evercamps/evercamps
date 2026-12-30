import { commit, rollback, startTransaction } from '@evershop/postgres-query-builder';
import { getConnection } from '../../../../lib/postgres/connection.js';
import { getRegisteredParticipantFields, type FieldSubject, type ParticipantFieldDefinition } from './definitions.js';
import type { OrganiserFieldInput } from './organiserFieldInput.js';
import {
  createOrganiserField,
  deleteOrganiserField,
  eraseOrganiserFieldAnswers,
  findOrganiserField,
  updateOrganiserField
} from './organiserFields.js';
import { getFieldSettings, REGISTRATION_FIELDS_SETTING } from './settings.js';

// The organiser field actions of Camp settings, each in its own transaction.
// They serve participant fields and registration fields: a code belongs to one
// field only, so only creating one needs to know what it is about.

async function inTransaction<T>(work: (connection: unknown) => Promise<T>): Promise<T> {
  const connection = await getConnection();
  await startTransaction(connection);
  try {
    const result = await work(connection);
    await commit(connection);
    return result;
  } catch (e) {
    await rollback(connection);
    throw e;
  }
}

export async function createParticipantField(
  input: OrganiserFieldInput,
  subject: FieldSubject = 'participant'
): Promise<ParticipantFieldDefinition> {
  // Codes of core and plugin fields, also of plugins switched off now (their
  // setting entries are kept), are never given to an organiser field.
  const taken = [
    ...getRegisteredParticipantFields().map((field) => field.code),
    ...(await getFieldSettings()).map((entry) => entry.code),
    ...(await getFieldSettings(REGISTRATION_FIELDS_SETTING)).map((entry) => entry.code)
  ];
  return inTransaction((connection) => createOrganiserField(connection, input, taken, subject));
}

export async function updateParticipantField(
  code: string,
  input: OrganiserFieldInput
): Promise<ParticipantFieldDefinition> {
  return inTransaction((connection) => updateOrganiserField(connection, code, input));
}

export async function deleteParticipantField(code: string): Promise<void> {
  await inTransaction((connection) => deleteOrganiserField(connection, code));
}

/**
 * "Erase answers": confirmed by typing the field's label. Removes every
 * answer from participants and registrations in one transaction.
 */
export async function eraseParticipantFieldAnswers(code: string, confirmation: unknown): Promise<void> {
  await inTransaction(async (connection) => {
    const field = await findOrganiserField(connection, code);
    if (!field) {
      throw new Error('Field not found');
    }
    const typed = typeof confirmation === 'string' ? confirmation.trim().toLowerCase() : '';
    if (typed !== field.label.trim().toLowerCase()) {
      throw new Error(`Type the label "${field.label}" to confirm`);
    }
    await eraseOrganiserFieldAnswers(connection, code);
  });
}
