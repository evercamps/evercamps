import type { NextFunction, Response } from 'express';
import { EvercampsRequest } from '../../../../types/request.js';
import {
  AdminRegistrationOrderError,
  findOpenOrders
} from '../../services/adminRegistrationOrders/index.js';
import { respond, toId } from '../../services/adminRegistrationOrders/respond.js';

// GET /api/customers/:id/open-orders: the customer's open orders, which the
// "Add registration" wizard offers to add to (ADR-0010)
export default async (request: EvercampsRequest, response: Response, _next: NextFunction) => {
  await respond(response, () => {
    const customerId = toId(request.params.id);
    if (!customerId) {
      throw new AdminRegistrationOrderError('INVALID_INPUT', 'Invalid customer id');
    }
    return findOpenOrders(customerId);
  });
};
