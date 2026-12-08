import { buildUrl } from '../../../../../lib/router/buildUrl.js';
import { listParticipantFields } from '../../../services/participantFields/fieldService.js';
import { fieldHasAnswers } from '../../../services/participantFields/organiserFields.js';

export default {
  Query: {
    participantFieldSettings: async (_root: unknown, _args: unknown, { pool }: { pool: any }) => {
      const fields = await listParticipantFields();
      return Promise.all(
        fields.map(async (field, index) => {
          const organiser = field.source === 'organiser';
          return {
            code: field.code,
            label: field.label,
            defaultLabel: field.defaultLabel,
            type: field.type,
            options: field.options ?? [],
            source: field.source ?? 'plugin',
            state: field.state,
            stateLocked: field.fixedState !== undefined,
            neverRequired: field.neverRequired === true,
            position: index,
            drawnByPlugin: field.drawnByPlugin === true,
            hasCondition: typeof field.condition === 'function',
            hasAnswers: organiser ? await fieldHasAnswers(pool, field.code) : false,
            updateApi: organiser ? buildUrl('updateParticipantField', { code: field.code }) : null,
            deleteApi: organiser ? buildUrl('deleteParticipantField', { code: field.code }) : null,
            eraseAnswersApi: organiser ? buildUrl('eraseParticipantFieldAnswers', { code: field.code }) : null
          };
        })
      );
    }
  }
};
