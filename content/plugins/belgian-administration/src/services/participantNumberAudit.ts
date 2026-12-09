import type { Request } from 'express';
import { pool } from '../core.js';
import { nationalNumberChange } from '../lib/fiscalData.js';
import { readNationalNumber } from '../lib/nationalNumberStore.js';
import { adminActor, writeAuditEntry } from './fiscalAuditLog.js';

// The child's national number is saved by core's participant routes
// (updateParticipant / createParticipant), which don't know about the audit
// log. Middleware around them compares the stored number before and after
// and logs an edit or a clear by the admin user (#250).

const BEFORE = 'fiscalAuditParticipantBefore';

export async function participantNumber(where: { uuid: string }) {
  const { rows } = await (pool as any).query(
    `SELECT participant_id, national_number FROM participant WHERE uuid::text = $1`,
    [where.uuid]
  );
  return rows[0]
    ? { participantId: Number(rows[0].participant_id), digits: readNationalNumber(rows[0].national_number) }
    : null;
}

/** Before core saves: remember the number, when the request posts one. */
export async function rememberParticipantNumber(request: Request, uuid: string): Promise<void> {
  if ((request.body || {}).national_number === undefined) {
    return;
  }
  const before = await participantNumber({ uuid });
  const locals = ((request as any).locals ??= {});
  locals[BEFORE] = before ?? { participantId: null, digits: null };
}

/** After core saved: log what happened to the number. */
export async function auditParticipantNumber(request: Request, uuid: string | null | undefined): Promise<void> {
  if ((request.body || {}).national_number === undefined || !uuid) {
    return;
  }
  const before = (request as any).locals?.[BEFORE] ?? { digits: null };
  const after = await participantNumber({ uuid: String(uuid) });
  if (!after) {
    return;
  }
  const change = nationalNumberChange(before.digits, after.digits);
  if (change) {
    await writeAuditEntry(adminActor(request), {
      action: change,
      participantId: after.participantId,
      details: { via: 'participant' }
    });
  }
}
