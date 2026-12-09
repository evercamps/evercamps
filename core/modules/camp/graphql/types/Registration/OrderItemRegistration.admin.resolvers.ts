import { camelCase } from '../../../../../lib/util/camelCase.js';
import { getRegistrationsBaseQuery } from '../../../services/getRegistrationsBaseQuery.js';

// The order page cancels a registration from its order line (ADR-0013), so
// an order line's registration exposes its status and take-off APIs.
export default {
  OrderItemRegistration: {
    registration: async (
      { registrationId }: { registrationId: number },
      _: unknown,
      { pool }: { pool: any }
    ) => {
      const query = getRegistrationsBaseQuery();
      query.select('registration.status', 'status');
      const row = await query
        .where('registration.registration_id', '=', registrationId)
        .load(pool);
      return row ? camelCase(row) : null;
    }
  }
};
