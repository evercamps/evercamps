import type { NextFunction } from 'express';
import { error } from '../../../../lib/log/logger.js';
import { pool } from '../../../../lib/postgres/connection.js';
import {
  INTERNAL_SERVER_ERROR,
  NOT_FOUND,
  OK
} from '../../../../lib/util/httpStatus.js';
import { EvercampsRequest } from '../../../../types/request.js';
import { EvercampsResponse } from '../../../../types/response.js';
import { renewInvitation } from '../../services/adminInvitation.js';
import {
  invitationEmailWarning,
  sendAdminInvitationEmail
} from '../../services/sendAdminInvitationEmail.js';

/** New link, valid 7 more days; the old link stops working */
export default async (
  request: EvercampsRequest,
  response: EvercampsResponse,
  next: NextFunction
): Promise<void> => {
  const inviter = request.getCurrentUser();
  try {
    const renewed = await renewInvitation(pool, String(request.params.id));
    if (!renewed) {
      response.status(NOT_FOUND);
      response.json({ error: { status: NOT_FOUND, message: 'Invitation not found' } });
      return;
    }
    const result = await sendAdminInvitationEmail(
      renewed.invitation,
      renewed.token,
      inviter?.full_name || inviter?.email || ''
    );
    response.status(OK);
    response.$body = {
      data: {
        uuid: renewed.invitation.uuid,
        emailStatus: result.status,
        warning: invitationEmailWarning(result)
      }
    };
    next();
  } catch (e) {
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
