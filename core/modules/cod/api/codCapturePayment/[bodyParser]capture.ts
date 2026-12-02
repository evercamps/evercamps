import {
  commit,
  getConnection,
  rollback,
  select,
  startTransaction
} from '@evershop/postgres-query-builder';
import { pool } from '../../../../lib/postgres/connection.js';
import { INVALID_PAYLOAD, OK } from '../../../../lib/util/httpStatus.js';
import {
  MANUAL_PAYMENT_METHOD,
  OFFLINE_CAPTURE_METHODS
} from '../../../checkout/services/manualPayment.js';
import { captureOfflinePayment } from '../../../oms/services/captureOfflinePayment.js';
import type { EvercampsRequest } from '../../../../types/request.js';
import type { EvercampsResponse } from '../../../../types/response.js';
import type { ENext } from '../../../../types/middleware.js';

// Offline capture: cash on delivery, and admin orders (payment method
// `manual`, ADR-0010) that are paid later in cash or by bank transfer.
export default async (request: EvercampsRequest, response: EvercampsResponse, next: ENext) => {
  const { order_id } = request.body as { order_id: string };

  const order = await select()
    .from('order')
    .where('uuid', '=', order_id)
    .and('payment_method', 'IN', OFFLINE_CAPTURE_METHODS)
    .and('payment_status', '=', 'pending')
    .load(pool);

  if (!order) {
    response.status(INVALID_PAYLOAD);
    response.json({
      error: {
        status: INVALID_PAYLOAD,
        message: 'Requested order does not exist or is not in pending payment status'
      }
    });
  } else {
    const connection = await getConnection(pool);
    try {
      await startTransaction(connection);
      await captureOfflinePayment(
        order.order_id as number,
        connection,
        order.payment_method === MANUAL_PAYMENT_METHOD
          ? 'Paid offline.'
          : 'Customer paid using cash.'
      );
      await commit(connection);
    } catch (e) {
      await rollback(connection);
      throw e;
    }

    response.status(OK);
    response.json({
      data: {}
    });
  }
};
