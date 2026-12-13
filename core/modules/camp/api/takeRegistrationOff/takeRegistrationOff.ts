import type { NextFunction, Response } from 'express';
import { EvercampsRequest } from '../../../../types/request.js';
import { takeRegistrationOff } from '../../services/adminRegistrationOrders/index.js';
import { param, respond, withOrderEditUrl } from '../../services/adminRegistrationOrders/respond.js';

// DELETE /api/registration-orders/registrations/:id (registration uuid), with
// { reason, note }: cancel a registration. Its order is never cancelled with
// it (GLOSSARY: Cancelled registration).
export default async (request: EvercampsRequest, response: Response, _next: NextFunction) => {
  const body = (request.body ?? {}) as { reason?: unknown; note?: unknown };
  await respond(response, async () =>
    withOrderEditUrl(
      await takeRegistrationOff(param(request.params.id), {}, {
        reason: typeof body.reason === 'string' ? body.reason : '',
        note: typeof body.note === 'string' ? body.note : null
      })
    )
  );
};
