import type { NextFunction, Response } from 'express';
import { EvercampsRequest } from '../../../../types/request.js';
import { takeRegistrationOff } from '../../services/adminRegistrationOrders/index.js';
import { param, respond } from '../../services/adminRegistrationOrders/respond.js';

// DELETE /api/registration-orders/registrations/:id (registration uuid):
// take a registration off (ADR-0010)
export default async (request: EvercampsRequest, response: Response, _next: NextFunction) => {
  await respond(response, () => takeRegistrationOff(param(request.params.id)));
};
