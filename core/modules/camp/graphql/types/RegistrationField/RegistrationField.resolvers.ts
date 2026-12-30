import {
  fieldsWithAnswers,
  listRegistrationFields,
  registrationFieldsToAsk
} from '../../../services/participantFields/fieldService.js';
import { readParticipantAnswers } from '../../../services/participantFields/storage.js';
import { type AnswerContext, canSeeAnswers } from '../../../services/participantFields/answerAccess.js';

async function registrationFieldAnswers(
  { registrationId }: { registrationId?: number | null },
  _: unknown,
  context: AnswerContext & { pool: any }
) {
  if (!registrationId) {
    return [];
  }
  const { rows } = await context.pool.query(
    `SELECT r.field_answers, p.customer_id
     FROM registration r JOIN participant p ON p.participant_id = r.registration_participant_id
     WHERE r.registration_id = $1`,
    [registrationId]
  );
  if (!rows[0] || !canSeeAnswers(rows[0].customer_id, context)) {
    return [];
  }
  const fields = await listRegistrationFields();
  return fieldsWithAnswers(readParticipantAnswers(rows[0], fields), fields);
}

export default {
  BookableVariant: {
    registrationFields: () => registrationFieldsToAsk()
  },
  CartItem: {
    registrationFields: () => registrationFieldsToAsk()
  },
  Registration: {
    fieldAnswers: registrationFieldAnswers
  },
  OrderItemRegistration: {
    fieldAnswers: registrationFieldAnswers
  }
};
