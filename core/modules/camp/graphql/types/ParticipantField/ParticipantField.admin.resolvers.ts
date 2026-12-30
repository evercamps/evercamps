import { listParticipantFields } from '../../../services/participantFields/fieldService.js';
import { toFieldSetting } from '../../../services/participantFields/fieldSetting.js';

export default {
  Query: {
    participantFieldSettings: async (_root: unknown, _args: unknown, { pool }: { pool: any }) => {
      const fields = await listParticipantFields();
      return Promise.all(fields.map((field, index) => toFieldSetting(pool, field, index)));
    }
  }
};
