import type { NextFunction, Request, Response } from 'express';
import { pool } from '../../../../lib/postgres/connection.js';
import { INVALID_PAYLOAD, OK } from '../../../../lib/util/httpStatus.js';
import {
  collectEditedAnswers,
  getParticipantFieldDefinitions
} from '../../services/participantFields/fieldService.js';
import { readParticipantAnswers, writeParticipantAnswers } from '../../services/participantFields/storage.js';

// POST /api/customer/participants/:id/fields (storefront, logged-in customer):
// the customer edits the participant field answers of one of their own
// participants on the account page. Body: answers keyed by field code.
// "Required" only applies when registering (product page, cart edit): here a
// field may be left empty. Types and each field's own validation still apply.
// The answers overwrite the stored ones.

function fail(response: Response, status: number, message: string) {
  response.status(status);
  response.json({ error: { status, message } });
}

export default async (request: Request, response: Response, _next: NextFunction) => {
  try {
    const customer = (request as any).locals?.customer ?? (request as any).getCurrentCustomer?.();
    if (!customer?.customer_id) {
      fail(response, 401, 'Please log in first');
      return;
    }
    const { rows } = await pool.query(
      `SELECT * FROM participant WHERE uuid::text = $1 AND customer_id = $2`,
      [String(request.params.id ?? ''), customer.customer_id]
    );
    const participant = rows[0];
    if (!participant) {
      fail(response, 404, 'Participant not found');
      return;
    }
    const definitions = await getParticipantFieldDefinitions();
    const answered = Object.keys(readParticipantAnswers(participant, definitions));
    let answers: Record<string, string | null>;
    try {
      answers = await collectEditedAnswers(request.body ?? {}, {
        answeredCodes: answered,
        enforceRequired: false
      });
    } catch (e: any) {
      fail(response, INVALID_PAYLOAD, e.message);
      return;
    }
    await writeParticipantAnswers(pool, participant.participant_id, answers, definitions);
    response.status(OK);
    response.json({ data: { success: true } });
  } catch (e: any) {
    fail(response, 500, e.message);
  }
};
