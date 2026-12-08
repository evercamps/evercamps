import type { NextFunction } from 'express';
import { error } from '../../../../lib/log/logger.js';
import { pool } from '../../../../lib/postgres/connection.js';
import {
  INTERNAL_SERVER_ERROR,
  INVALID_PAYLOAD,
  OK
} from '../../../../lib/util/httpStatus.js';
import { EvercampsRequest } from '../../../../types/request.js';
import { EvercampsResponse } from '../../../../types/response.js';
import { createInvitation, InvitationError } from '../../services/adminInvitation.js';
import {
  invitationEmailWarning,
  sendAdminInvitationEmail
} from '../../services/sendAdminInvitationEmail.js';

export default async (
  request: EvercampsRequest,
  response: EvercampsResponse,
  next: NextFunction
): Promise<void> => {
  const inviter = request.getCurrentUser();
  try {
    const { invitation, token } = await createInvitation(pool, {
      fullName: request.body.full_name,
      email: request.body.email,
      invitedBy: inviter?.admin_user_id ?? null
    });
    const result = await sendAdminInvitationEmail(
      invitation,
      token,
      inviter?.full_name || inviter?.email || ''
    );

    response.status(OK);
    response.$body = {
      data: {
        uuid: invitation.uuid,
        email: invitation.email,
        fullName: invitation.full_name,
        emailStatus: result.status,
        warning: invitationEmailWarning(result)
      }
    };
    next();
  } catch (e) {
    if (e instanceof InvitationError) {
      response.status(INVALID_PAYLOAD);
      response.json({ error: { status: INVALID_PAYLOAD, message: e.message } });
      return;
    }
    error(e);
    response.status(INTERNAL_SERVER_ERROR);
    response.json({
      error: {
        status: INTERNAL_SERVER_ERROR,
        message: e instanceof Error ? e.message : String(e)
      }
    });
  }
};
