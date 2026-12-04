import type { NextFunction, Request, Response } from 'express';
import { INVALID_PAYLOAD, OK } from '../../../../lib/util/httpStatus.js';
import { deleteParticipantField } from '../../services/participantFields/organiserFieldActions.js';

// DELETE /api/participantFields/:code: refused while the field has answers.
export default async (request: Request, response: Response, _next: NextFunction) => {
  try {
    const code = String(request.params.code ?? '');
    await deleteParticipantField(code);
    response.status(OK);
    response.json({ data: { code } });
  } catch (e: any) {
    response.status(INVALID_PAYLOAD);
    response.json({ error: { status: INVALID_PAYLOAD, message: e.message } });
  }
};
