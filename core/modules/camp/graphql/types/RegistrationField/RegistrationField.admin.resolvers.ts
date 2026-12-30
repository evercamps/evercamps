import { buildUrl } from '../../../../../lib/router/buildUrl.js';
import { listRegistrationFields } from '../../../services/participantFields/fieldService.js';
import { toFieldSetting } from '../../../services/participantFields/fieldSetting.js';

export default {
  Query: {
    registrationFieldSettings: async (_root: unknown, _args: unknown, { pool }: { pool: any }) => {
      const fields = await listRegistrationFields();
      return Promise.all(fields.map((field, index) => toFieldSetting(pool, field, index)));
    }
  },
  Registration: {
    saveFieldAnswersApi: ({ uuid }: { uuid: string }) => buildUrl('updateRegistrationFields', { id: uuid })
  }
};
