import type { NextFunction, Request, Response } from 'express';
import { pool } from '../../../../lib/postgres/connection.js';
import { INVALID_PAYLOAD, OK } from '../../../../lib/util/httpStatus.js';
import { collectEditedAnswers, listRegistrationFields } from '../../services/participantFields/fieldService.js';
import {
  loadRegistrationAnswers,
  writeRegistrationAnswers
} from '../../services/participantFields/registrationAnswers.js';

// PATCH /api/registrations/:id/fields: the organiser edits the registration
// field answers of one registration. Body: answers keyed by field code; an
// empty answer clears it. Nothing is required in the admin. The order line
// keeps what was entered when registering.

function fail(response: Response, status: number, message: string) {
  response.status(status);
  response.json({ error: { status, message } });
}

export default async (request: Request, response: Response, _next: NextFunction) => {
  try {
    const { rows } = await pool.query(`SELECT registration_id FROM registration WHERE uuid::text = $1`, [
      String(request.params.id ?? '')
    ]);
    if (!rows[0]) {
      fail(response, 404, 'Registration not found');
      return;
    }
    const registrationId = Number(rows[0].registration_id);
    const fields = await listRegistrationFields();
    const current = await loadRegistrationAnswers(pool, [registrationId], fields);
    let answers: Record<string, string | null>;
    try {
      answers = await collectEditedAnswers(request.body ?? {}, {
        shownAnswers: current.get(registrationId) ?? {},
        fields
      });
    } catch (e: any) {
      fail(response, INVALID_PAYLOAD, e.message);
      return;
    }
    await writeRegistrationAnswers(pool, registrationId, answers);
    response.status(OK);
    response.json({ data: { success: true } });
  } catch (e: any) {
    fail(response, 500, e.message);
  }
};
