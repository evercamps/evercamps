import { commit, rollback, startTransaction } from '@evershop/postgres-query-builder';
import type { Request, Response, NextFunction } from 'express';
import { error } from '../../../../../lib/log/logger.js';
import { getConnection } from '../../../../../lib/postgres/connection.js';
import {
  INTERNAL_SERVER_ERROR,
  INVALID_PAYLOAD,
  OK
} from '../../../../../lib/util/httpStatus.js';
import {
  acceptInvitation,
  InvitationError,
  validateInvitationPassword
} from '../../../services/adminInvitation.js';

// Creates the admin user from the invitation (once), then logs them in.
export default async (request: Request, response: Response, next: NextFunction) => {
  const { token, password, confirm_password: confirmation } = request.body || {};
  const invalid = validateInvitationPassword(password, confirmation);
  if (invalid) {
    response.status(INVALID_PAYLOAD).json({
      error: { status: INVALID_PAYLOAD, message: invalid }
    });
    return;
  }

  let accepted: { adminUserId: number; email: string };
  const connection = await getConnection();
  try {
    await startTransaction(connection);
    accepted = await acceptInvitation(connection, token, password);
    await commit(connection);
  } catch (e) {
    await rollback(connection);
    if (e instanceof InvitationError) {
      response.status(INVALID_PAYLOAD).json({
        error: { status: INVALID_PAYLOAD, message: e.message }
      });
      return;
    }
    error(e);
    response.status(INTERNAL_SERVER_ERROR).json({
      error: { status: INTERNAL_SERVER_ERROR, message: 'Something went wrong' }
    });
    return;
  }

  try {
    await request.loginUserWithEmail(accepted.email, password);
    response.status(OK).json({ data: { sid: request.sessionID } });
  } catch (e) {
    // The account exists; the invitee can still log in on the login page.
    error(e);
    response.status(OK).json({ data: { loginRequired: true } });
  }
};
