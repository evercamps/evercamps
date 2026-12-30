import {
  fieldsToAsk,
  fieldsWithAnswers,
  getParticipantFieldDefinitions
} from '../../../services/participantFields/fieldService.js';
import { buildUrl } from '../../../../../lib/router/buildUrl.js';
import { type AnswerContext, canSeeAnswers } from '../../../services/participantFields/answerAccess.js';
import { readParticipantAnswers } from '../../../services/participantFields/storage.js';
import { loadFieldTarget } from '../../../services/participantFields/target.js';

interface Context extends AnswerContext {
  pool: any;
}

// Participant objects in GraphQL are camelCased rows; answers are read by
// column name.
function toRow(participant: Record<string, any>): Record<string, any> {
  const row: Record<string, any> = {};
  for (const [key, value] of Object.entries(participant)) {
    row[key.replace(/[A-Z]/g, (c) => `_${c.toLowerCase()}`)] = value;
  }
  return row;
}

export default {
  Query: {
    participantFieldsToAsk: () => fieldsToAsk(null)
  },
  BookableVariant: {
    participantFields: async ({ productVariantId }: { productVariantId: number }, _: unknown, { pool }: Context) =>
      fieldsToAsk(await loadFieldTarget(pool, { variantId: productVariantId }))
  },
  CartItem: {
    participantFields: async (
      { productId, productVariantId }: { productId?: number; productVariantId?: number | null },
      _: unknown,
      { pool }: Context
    ) => fieldsToAsk(await loadFieldTarget(pool, { productId, variantId: productVariantId }))
  },
  Participant: {
    saveFieldAnswersApi: ({ uuid }: { uuid: string }) => buildUrl('updateMyParticipantFields', { id: uuid }),
    fieldAnswers: async (participant: Record<string, any>, _: unknown, context: Context) => {
      if (!canSeeAnswers(participant.customerId, context)) {
        return [];
      }
      const answers = readParticipantAnswers(toRow(participant), await getParticipantFieldDefinitions());
      return fieldsWithAnswers(answers);
    }
  }
};
