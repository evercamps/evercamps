import {
  commit,
  getConnection,
  rollback,
  startTransaction
} from '@evershop/postgres-query-builder';
import type { NextFunction, Response } from 'express';
import { error } from '../../../../lib/log/logger.js';
import { pool } from '../../../../lib/postgres/connection.js';
import { INTERNAL_SERVER_ERROR, INVALID_PAYLOAD, OK } from '../../../../lib/util/httpStatus.js';
import type { EvercampsRequest } from '../../../../types/request.js';
import { refundOffline } from '../../services/refundOffline.js';
import { RefundError } from '../../services/refunds.js';

// POST /api/orders/:id/refunds (order uuid), with { amount, note }: records a
// refund the organiser paid back outside the app on an admin order (#272).
export default async (request: EvercampsRequest, response: Response, _next: NextFunction) => {
  const body = (request.body ?? {}) as { amount?: unknown; note?: unknown };
  const connection = await getConnection(pool);
  try {
    await startTransaction(connection);
    const result = await refundOffline(String(request.params.id), body, connection);
    await commit(connection);
    response.status(OK);
    response.json({ data: result });
  } catch (err) {
    await rollback(connection);
    const known = err instanceof RefundError;
    if (!known) error(err);
    const status = known ? INVALID_PAYLOAD : INTERNAL_SERVER_ERROR;
    response.status(status);
    response.json({
      error: { status, message: err instanceof Error ? err.message : String(err) }
    });
  }
};
