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
  assertRefundable,
  loadRefundSummary,
  parseRefundAmount,
  recordRefund,
  RefundError
} from '../../../oms/services/refunds.js';
import { createMollieClient } from '@mollie/api-client';
import type { EvercampsRequest } from '../../../../types/request.js';
import type { EvercampsResponse } from '../../../../types/response.js';
import type { ENext } from '../../../../types/middleware.js';

export default async (request: EvercampsRequest, response: EvercampsResponse, next: ENext) => {
  const connection = await getConnection(pool);
  try {
    await startTransaction(connection);

    const { order_id } = request.body as { order_id: number; amount: unknown };

    // Locked, so two refunds at once can't both pass the remainder check
    const { rows: orders } = await connection.query(
      `SELECT * FROM "order" WHERE order_id = $1 FOR UPDATE`,
      [Number(order_id)]
    );
    const order = orders[0];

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

    // A refund can't be more than what is left, pending refunds included (#272)
    const amount = parseRefundAmount((request.body as { amount: unknown }).amount);
    try {
      assertRefundable(order, await loadRefundSummary(order.order_id, connection), amount);
    } catch (e) {
      if (!(e instanceof RefundError)) throw e;
      response.status(INVALID_PAYLOAD);
      response.json({ error: { status: INVALID_PAYLOAD, message: e.message } });
      await rollback(connection);
      return;
    }

    const paymentTransaction = await select()
      .from('payment_transaction')
      .where('payment_transaction_order_id', '=', order.order_id)
      // The Mollie payment itself, not an earlier refund of it: refunds are
      // stored on the same order with their own re_... id
      .and('payment_action', '=', 'capture')
      .load(connection);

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

    const mollieClient = createMollieClient({ apiKey });

    debug(`We want to refund amount: ${new Intl.NumberFormat('en-US', {
      minimumFractionDigits: 2,
      maximumFractionDigits: 2
    }).format(amount!)}`);

    const refund = await mollieClient.paymentRefunds.create({
      paymentId: paymentTransaction.transaction_id,
      amount: {
        value: new Intl.NumberFormat('en-US', {
          minimumFractionDigits: 2,
          maximumFractionDigits: 2
        }).format(amount!),
        currency: order.currency
      },
      metadata: {
        order_id: order.order_id
      }
    });

    // Pending until Mollie's webhook confirms it (#272)
    await recordRefund(connection, {
      orderId: order.order_id,
      amount: amount!,
      status: 'pending',
      transactionType: 'online',
      transactionId: refund.id,
      parentTransactionId: paymentTransaction.transaction_id,
      additionalInformation: JSON.stringify(refund)
    });

    await insert('order_activity')
      .given({
        order_activity_order_id: order.order_id,
        comment: `Refund request ${refund.amount.value} ${refund.amount.currency} with mollie refund-id ${refund.id}`
      })
      .execute(connection);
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
