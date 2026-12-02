import type { NextFunction, Response } from 'express';
import { EvercampsRequest } from '../../../../types/request.js';
import { previewTakeRegistrationOff } from '../../services/adminRegistrationOrders/index.js';
import { param, respond } from '../../services/adminRegistrationOrders/respond.js';

// GET /api/registration-orders/registrations/:id/take-off: what taking the
// registration off would cancel, for the confirmation
export default async (request: EvercampsRequest, response: Response, _next: NextFunction) => {
  await respond(response, () => previewTakeRegistrationOff(param(request.params.id)));
};
