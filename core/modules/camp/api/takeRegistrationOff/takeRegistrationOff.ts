import type { NextFunction, Response } from 'express';
import { EvercampsRequest } from '../../../../types/request.js';
import {
  isAdminRegistrationOrderError,
  takeRegistrationOff
} from '../../services/adminRegistrationOrders/index.js';
import { param, respond, withOrderEditUrl } from '../../services/adminRegistrationOrders/respond.js';

// DELETE /api/registration-orders/registrations/:id (registration uuid):
// cancel a registration (ADR-0010). A paid order is refused with a link to
// its order page.
export default async (request: EvercampsRequest, response: Response, _next: NextFunction) => {
  await respond(response, async () => {
    try {
      return withOrderEditUrl(await takeRegistrationOff(param(request.params.id)));
    } catch (e) {
      if (isAdminRegistrationOrderError(e) && e.code === 'ORDER_NOT_CANCELLABLE') {
        Object.assign(e.details, withOrderEditUrl(e.details as { order: any }));
      }
      throw e;
    }
  });
};
