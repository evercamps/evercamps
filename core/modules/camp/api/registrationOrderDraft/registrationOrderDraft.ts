import type { NextFunction, Response } from 'express';
import { EvercampsRequest } from '../../../../types/request.js';
import {
  AdminRegistrationOrderError,
  getRegistrationOrderDraft
} from '../../services/adminRegistrationOrders/index.js';
import { respond, toId } from '../../services/adminRegistrationOrders/respond.js';

// GET /api/registration-orders/draft?participant_id=&product_id=&variant_id=&customer_id=&email=
// What the "Add registration" wizard shows: the participant and its customer,
// the variant (price, member price, free seats), the participant fields
// prefilled from the participant, the checkout fields for the customer, and
// the customer that already has an email (to offer selecting it).
export default async (request: EvercampsRequest, response: Response, _next: NextFunction) => {
  await respond(response, () => {
    const q = request.query as Record<string, unknown>;
    const participantId = toId(q.participant_id);
    if (!participantId) {
      throw new AdminRegistrationOrderError('INVALID_INPUT', 'participant_id is required');
    }
    const email = Array.isArray(q.email) ? q.email[0] : q.email;
    return getRegistrationOrderDraft({
      participantId,
      productId: toId(q.product_id),
      variantId: toId(q.variant_id),
      customerId: toId(q.customer_id),
      email: typeof email === 'string' && email.trim() !== '' ? email : null
    });
  });
};
