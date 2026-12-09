import {
  commit,
  getConnection,
  rollback,
  select,
  startTransaction
} from '@evershop/postgres-query-builder';
import type { Response, NextFunction } from 'express';
import { error } from '../../../../lib/log/logger.js';
import { pool } from '../../../../lib/postgres/connection.js';
import {
  INTERNAL_SERVER_ERROR,
  INVALID_PAYLOAD,
  OK
} from '../../../../lib/util/httpStatus.js';
import { OFFLINE_CAPTURE_METHODS } from '../../../checkout/services/manualPayment.js';
import { recordOfflineRefund, RefundError } from '../../services/refunds.js';
import type { EvercampsRequest } from '../../../../types/request.js';

// Records money the organiser paid back themselves on an order paid offline
// (cash on delivery, or an admin order paid offline; ADR-0013).
export default async (
  request: EvercampsRequest,
  response: Response,
  next: NextFunction
) => {
  const { amount, note } = request.body as { amount: string | number; note?: string };
  const connection = await getConnection(pool);
  try {
    await startTransaction(connection);
    const order = await select()
      .from('order')
      .where('uuid', '=', request.params.id as string)
      .and('payment_method', 'IN', OFFLINE_CAPTURE_METHODS)
      .load(connection, false);
    if (!order) {
      throw new RefundError('Only an order paid offline can have a refund recorded');
    }
    // Lock the order so two refunds can't both pass the net paid check
    await connection.query(`SELECT order_id FROM "order" WHERE order_id = $1 FOR UPDATE`, [
      order.order_id
    ]);
    const recorded = await recordOfflineRefund(
      order.order_id,
      amount,
      note?.trim() || undefined,
      connection
    );
    await commit(connection);
    response.status(OK);
    response.json({ data: { amount: recorded } });
  } catch (err) {
    await rollback(connection);
    const invalid = err instanceof RefundError;
    if (!invalid) {
      error(err);
    }
    response.status(invalid ? INVALID_PAYLOAD : INTERNAL_SERVER_ERROR);
    response.json({
      error: {
        status: invalid ? INVALID_PAYLOAD : INTERNAL_SERVER_ERROR,
        message: err instanceof Error ? err.message : String(err)
      }
    });
  }
};
