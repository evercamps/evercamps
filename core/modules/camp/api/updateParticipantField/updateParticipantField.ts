import type { NextFunction, Request, Response } from 'express';
import { INVALID_PAYLOAD, OK } from '../../../../lib/util/httpStatus.js';
import { updateParticipantField } from '../../services/participantFields/organiserFieldActions.js';

// PATCH /api/participantFields/:code: label, type and options of an organiser
// field. The type is refused while answers exist; the code never changes.
export default async (request: Request, response: Response, _next: NextFunction) => {
  try {
    const code = String(request.params.code ?? '');
    const field = await updateParticipantField(code, request.body ?? {});
    response.status(OK);
    response.json({ data: field });
  } catch (e: any) {
    response.status(INVALID_PAYLOAD);
    response.json({ error: { status: INVALID_PAYLOAD, message: e.message } });
  }
};
