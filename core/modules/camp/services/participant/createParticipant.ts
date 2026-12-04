import {
  commit,
  insert,
  PoolClient,
  rollback,
  startTransaction
} from '@evershop/postgres-query-builder';
import { JSONSchemaType } from 'ajv';
import { emit } from '../../../../lib/event/emitter.js';
import { getConnection } from '../../../../lib/postgres/connection.js';
import { hookable } from '../../../../lib/util/hookable.js';
import {
  getValue,
  getValueSync
} from '../../../../lib/util/registry.js';
import { getAjv } from '../../../base/services/getAjv.js';
import {
  findCustomerParticipant,
  resolveParticipantCustomer
} from './customerParticipant.js';
import participantDataSchema from './participantDataSchema.json' with { type: 'json' };
import { collectEditedAnswers } from '../participantFields/fieldService.js';
import { withoutAnswers, writeParticipantAnswers } from '../participantFields/storage.js';

export type ParticipantData = {  
  firstName?: string,
  lastName?: string,
  [key: string]: any
};

function validateParticipantDataBeforeInsert(data: ParticipantData) {
  const ajv = getAjv();
  (participantDataSchema as JSONSchemaType<any>).required = ['first_name', 'last_name'];
  const jsonSchema = getValueSync(
    'createParticipantDataJsonSchema',
    participantDataSchema,
    {}
  );
  const validate = ajv.compile(jsonSchema);
  const valid = validate(data);
  if (valid) {    
    return data;
  } else {
    throw new Error(validate.errors?.[0]?.message ?? 'Validation failed');
  }
}

async function insertParticipantData(data: ParticipantData, connection: PoolClient) {
  const participant = await insert('participant').given(data).execute(connection);  
  return participant;
}

/**
 * Create participant service. This service will create a participant with all related data
 * @param {Object} data
 * @param {Object} context
 */
async function createParticipant(data: ParticipantData, context: Record<string, any> = {}) {
  const connection = await getConnection();
  await startTransaction(connection);
  try {
    const participantData = await getValue(
      'participantDataBeforeCreate',
      data,
      context
    );
    // Participant field answers (#225): every asked field, checked by its
    // type and its own validation; "required" isn't enforced for an
    // organiser. Stored after the insert, in their column or JSON store.
    const answers = await collectEditedAnswers(participantData, { enforceRequired: false });
    const columnData = await withoutAnswers(participantData, answers);
    // Validate participant data
    validateParticipantDataBeforeInsert(columnData);
    const { first_name, last_name } = columnData;

    // A participant belongs to one customer; within that customer the name
    // decides identity (#216). Without a customer, only participants without
    // a customer count.
    const customer = await resolveParticipantCustomer(connection, {
      customerId: participantData.customer_id,
      email: participantData.customer_email
    });
    columnData.customer_id = customer.customerId;
    columnData.customer_email = customer.email;

    const existingParticipantId = await findCustomerParticipant(
      connection,
      customer,
      first_name,
      last_name
    );
    if (existingParticipantId) {
      throw new Error('Participant already exists');
    }
    // Insert participant data
    const participant = await hookable(insertParticipantData, context)(columnData, connection);
    await writeParticipantAnswers(
      connection,
      Number(participant.participant_id ?? participant.insertId),
      answers
    );

    await commit(connection);
    return participant;
  } catch (e) {
    await rollback(connection);
    throw e;
  }
}

/**
 * Create participant service. This service will create a participant with all related data
 * @param {Object} data
 * @param {Object} context
 */
export default async (data: ParticipantData, context: Record<string, unknown> ): Promise<ParticipantData> => {
  // Make sure the context is either not provided or is an object
  if (context && typeof context !== 'object') {
    throw new Error('Context must be an object');
  }
  const participant = await hookable(createParticipant, context)(data, context);
  return participant;
};
