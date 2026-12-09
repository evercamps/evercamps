import type { Request } from 'express';
import { auditParticipantNumber } from '../../services/participantNumberAudit.js';

// Extra middleware on core route updateParticipant, after it saved: an edited
// or cleared national number goes into the audit log (#250).
export default async (request: Request) => {
  await auditParticipantNumber(request, String(request.params.id ?? ''));
};
