import type { NextFunction, Request, Response } from 'express';
import { INVALID_PAYLOAD, OK } from '../../../../lib/util/httpStatus.js';
import { createParticipantField } from '../../services/participantFields/organiserFieldActions.js';

// POST /api/participantFields: the organiser creates a participant field
// (label, type text / long_text / date / choice / yes_no, options), or with
// subject "registration" a registration field.
export default async (request: Request, response: Response, _next: NextFunction) => {
  try {
    const field = await createParticipantField(
      request.body ?? {},
      request.body?.subject === 'registration' ? 'registration' : 'participant'
    );
    response.status(OK);
    response.json({ data: field });
  } catch (e: any) {
    response.status(INVALID_PAYLOAD);
    response.json({ error: { status: INVALID_PAYLOAD, message: e.message } });
  }
};
