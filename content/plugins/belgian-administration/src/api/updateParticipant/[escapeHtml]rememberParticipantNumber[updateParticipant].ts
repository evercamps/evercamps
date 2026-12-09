import type { Request } from 'express';
import { rememberParticipantNumber } from '../../services/participantNumberAudit.js';

// Extra middleware on core route updateParticipant (PATCH /api/participants/:id),
// before it saves: the child's national number as it was, for the audit log (#250).
export default async (request: Request) => {
  await rememberParticipantNumber(request, String(request.params.id ?? ''));
};
