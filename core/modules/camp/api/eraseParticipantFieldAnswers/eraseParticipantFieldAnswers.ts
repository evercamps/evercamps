import type { NextFunction, Request, Response } from 'express';
import { INVALID_PAYLOAD, OK } from '../../../../lib/util/httpStatus.js';
import { eraseParticipantFieldAnswers } from '../../services/participantFields/organiserFieldActions.js';

// POST /api/participantFields/:code/erase { confirm: "<the field's label>" }:
// removes every answer to an organiser field from participants and
// registrations, in one transaction.
export default async (request: Request, response: Response, _next: NextFunction) => {
  try {
    const code = String(request.params.code ?? '');
    await eraseParticipantFieldAnswers(code, request.body?.confirm);
    response.status(OK);
    response.json({ data: { code } });
  } catch (e: any) {
    response.status(INVALID_PAYLOAD);
    response.json({ error: { status: INVALID_PAYLOAD, message: e.message } });
  }
};
