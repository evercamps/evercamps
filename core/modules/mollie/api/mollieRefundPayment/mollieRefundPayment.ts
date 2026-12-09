import {
  select,
  getConnection,
  startTransaction,
  insert,
  commit,
  rollback
} from '@evershop/postgres-query-builder';
import { error, debug } from '../../../../lib/log/logger.js';
import { pool } from '../../../../lib/postgres/connection.js';
import {
  OK,
  INVALID_PAYLOAD,
  INTERNAL_SERVER_ERROR
} from '../../../../lib/util/httpStatus.js';
import { getMollieApiKey } from '../../services/getMollieApiKey.js';
import {
  RefundError,
  updateRefundStatus,
  validateRefund
} from '../../../oms/services/refunds.js';
import { createMollieClient } from '@mollie/api-client';
import type { EvercampsRequest } from '../../../../types/request.js';
import type { EvercampsResponse } from '../../../../types/response.js';
import type { ENext } from '../../../../types/middleware.js';

export default async (request: EvercampsRequest, response: EvercampsResponse, next: ENext) => {
  const connection = await getConnection(pool);
  try {
    await startTransaction(connection);

    const { order_id, amount: amountInput } = request.body as {
      order_id: number;
      amount: string | number;
    };

    const order = await select()
      .from('order')
      .where('order_id', '=', order_id)
      .load(connection, false);

    if (!order || order.payment_method !== 'mollie') {
      response.status(INVALID_PAYLOAD);
      response.json({
        error: {
          status: INVALID_PAYLOAD,
          message: 'Invalid order'
        }
      });
      await rollback(connection);
      return;
    }

    const paymentTransaction = await select()
      .from('payment_transaction')
      .where('payment_transaction_order_id', '=', order.order_id)
      // The Mollie payment itself, not an earlier refund of it: refunds are
      // stored on the same order with their own re_... id
      .and('payment_action', '=', 'capture')
      .load(connection, false);

    if (!paymentTransaction) {
      response.status(INVALID_PAYLOAD);
      response.json({
        error: {
          status: INVALID_PAYLOAD,
          message: 'Can not find payment transaction'
        }
      });
      await rollback(connection);
      return;
    }

    const apiKey = await getMollieApiKey();
    if (!apiKey) {
      response.status(INVALID_PAYLOAD);
      response.json({
        error: {
          status: INVALID_PAYLOAD,
          message: 'Invalid apikey'
        }
      });
      await rollback(connection);
      return;
    }

    let amount: number;
    try {
      // Paid, and at most the net paid (ADR-0013)
      amount = await validateRefund(order, amountInput, connection);
    } catch (e) {
      if (!(e instanceof RefundError)) {
        throw e;
      }
      response.status(INVALID_PAYLOAD);
      response.json({
        error: {
          status: INVALID_PAYLOAD,
          message: e.message
        }
      });
      await rollback(connection);
      return;
    }

    const mollieClient = createMollieClient({ apiKey });

    debug(`We want to refund amount: ${new Intl.NumberFormat('en-US', {
      minimumFractionDigits: 2,
      maximumFractionDigits: 2
    }).format(amount)}`);

    const refund = await mollieClient.paymentRefunds.create({
      paymentId: paymentTransaction.transaction_id,
      amount: {
        value: new Intl.NumberFormat('en-US', {
          minimumFractionDigits: 2,
          maximumFractionDigits: 2
        }).format(amount),
        currency: order.currency
      },
      metadata: {
        order_id: order.order_id
      }
    });

    await insert('payment_transaction')
      .given({
        payment_transaction_order_id: order.order_id,
        transaction_id: refund.id,
        parent_transaction_id: paymentTransaction.transaction_id,
        amount: amount,
        currency: order.currency,
        payment_action: 'refund',
        transaction_type: 'online',
        additional_information: JSON.stringify(refund)
      })
      .execute(connection);

    await insert('order_activity')
      .given({
        order_activity_order_id: order.order_id,
        comment: `Refund request ${refund.amount.value} ${refund.amount.currency} with mollie refund-id ${refund.id}`
      })
      .execute(connection, false);
    // A refund counts from the moment it is requested; the webhook drops it
    // again if Mollie fails it (ADR-0013)
    await updateRefundStatus(order.order_id, connection);
    await commit(connection);
    response.status(OK);
    response.json({
      data: {
        amount: refund.amount.value
      }
    });
  } catch (err) {
    error(err);
    await rollback(connection);
    response.status(INTERNAL_SERVER_ERROR);
    response.json({
      error: {
        status: INTERNAL_SERVER_ERROR,
        message: (err as Error).message
      }
    });
  }
};
