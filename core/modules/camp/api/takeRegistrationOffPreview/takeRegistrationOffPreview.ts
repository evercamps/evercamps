import type { NextFunction, Response } from 'express';
import { EvercampsRequest } from '../../../../types/request.js';
import { previewTakeRegistrationOff } from '../../services/adminRegistrationOrders/index.js';
import { param, respond, withOrderEditUrl } from '../../services/adminRegistrationOrders/respond.js';

// GET /api/registration-orders/registrations/:id/take-off: what cancelling
// the registration would do, for the confirmation (with the order page link)
export default async (request: EvercampsRequest, response: Response, _next: NextFunction) => {
  await respond(response, async () =>
    withOrderEditUrl(await previewTakeRegistrationOff(param(request.params.id)))
  );
};
