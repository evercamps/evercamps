import type { Request } from 'express';
import { getDelegate } from '../../core.js';
import { auditParticipantNumber } from '../../services/participantNumberAudit.js';

// Extra middleware on core route createParticipant (POST /api/participants),
// after it saved: a participant created with a national number is logged as
// an edit (#250).
export default async (request: Request) => {
  const participant = getDelegate<{ uuid?: string }>('createParticipant', request as any);
  await auditParticipantNumber(request, participant?.uuid);
};
