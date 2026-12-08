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
import { revokeInvitation } from '../../services/adminInvitation.js';

export default async (
  request: EvercampsRequest,
  response: EvercampsResponse,
  next: NextFunction
): Promise<void> => {
  try {
    if (!(await revokeInvitation(pool, String(request.params.id)))) {
      response.status(NOT_FOUND);
      response.json({ error: { status: NOT_FOUND, message: 'Invitation not found' } });
      return;
    }
    response.status(OK);
    response.$body = { data: { uuid: request.params.id } };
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
