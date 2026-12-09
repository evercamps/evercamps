import {
  insert,
  startTransaction,
  commit,
  rollback,
  select
} from '@evershop/postgres-query-builder';
import type { PoolClient } from '@evershop/postgres-query-builder';
import { emit } from '../../../../lib/event/emitter.js';
import { debug, error } from '../../../../lib/log/logger.js';
import { getConnection } from '../../../../lib/postgres/connection.js';
import { updatePaymentStatus } from '../../../oms/services/updatePaymentStatus.js';
import { updateRefundStatus } from '../../../oms/services/refunds.js';
import { getMollieApiKey } from '../../services/getMollieApiKey.js';
import { createMollieClient } from '@mollie/api-client';
import { INVALID_PAYLOAD } from '../../../../lib/util/httpStatus.js';
import type { EvercampsRequest } from '../../../../types/request.js';
import type { EvercampsResponse } from '../../../../types/response.js';
import type { ENext } from '../../../../types/middleware.js';

type MollieRefundsResponse = {
  _embedded: {
    refunds: Array<{
      id: string;
      amount: { value: string; currency: string };
      status: string;
    }>;
  };
};

type MollieRefund = MollieRefundsResponse['_embedded']['refunds'][number];

/**
 * Brings the order's refund transactions in line with the refunds Mollie
 * knows: a refund that failed or was cancelled no longer counts, and a refund
 * made in the Mollie dashboard is added.
 */
async function syncMollieRefunds(
  order: Record<string, any>,
  paymentId: string,
  refunds: MollieRefund[],
  connection: PoolClient
): Promise<void> {
  for (const refund of refunds) {
    const { rows } = await connection.query(
      `SELECT payment_transaction_id FROM payment_transaction
       WHERE payment_transaction_order_id = $1 AND transaction_id = $2`,
      [order.order_id, refund.id]
    );
    const known = rows.length > 0;
    if (refund.status === 'failed' || refund.status === 'canceled') {
      if (known) {
        await connection.query(
          `DELETE FROM payment_transaction WHERE payment_transaction_id = $1`,
          [rows[0].payment_transaction_id]
        );
        await insert('order_activity')
          .given({
            order_activity_order_id: order.order_id,
            comment: `Mollie refund ${refund.id} of ${refund.amount.value} ${refund.amount.currency} ${refund.status === 'failed' ? 'failed' : 'was cancelled'}; it no longer counts as refunded.`
          })
          .execute(connection, false);
      }
    } else if (!known) {
      await insert('payment_transaction')
        .given({
          payment_transaction_order_id: order.order_id,
          transaction_id: refund.id,
          parent_transaction_id: paymentId,
          amount: Number(refund.amount.value),
          currency: refund.amount.currency,
          payment_action: 'refund',
          transaction_type: 'online',
          additional_information: JSON.stringify(refund)
        })
        .execute(connection, false);
      await insert('order_activity')
        .given({
          order_activity_order_id: order.order_id,
          comment: `Refund made at Mollie: ${refund.amount.value} ${refund.amount.currency} (refund-id ${refund.id})`
        })
        .execute(connection, false);
    }
  }
}

export default async (request: EvercampsRequest, response: EvercampsResponse, next: ENext) => {
  const paymentId = (request.body as { id: string }).id;

  debug(`Received webhook call with payment id: ${paymentId}`);

  const connection: PoolClient = await getConnection();

  try {
    await startTransaction(connection);
    const transaction = await select()
      .from('payment_transaction')
      .where('transaction_id', '=', paymentId)
      .load(connection);

    if (!transaction) {
      error('transaction id not found');
      response.status(200).send();
      await rollback(connection);
      return;
    }

    const order = await select()
      .from('order')
      .where('order_id', '=', transaction.payment_transaction_order_id)
      .load(connection);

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

    debug(`Mollie create client with apikey ${apiKey}`);
    const mollieClient = createMollieClient({ apiKey });

    const payment = await mollieClient.payments.get(paymentId);

    if (!payment) {
      error('no payment found');
      response.json({ received: true });
      await rollback(connection);
      return;
    }

    debug(JSON.stringify(payment));

    switch (payment.status) {
      case 'paid':
        debug(`payment status paid received: ${paymentId}`);

        if (
          order.payment_status === 'paid' ||
          order.payment_status === 'refunded' ||
          order.payment_status === 'partial_refunded'
        ) {
          // A refund changed at Mollie: bring the order's refund
          // transactions in line, then the payment status (ADR-0013)
          const refundsResponse = await fetch(
            `https://api.mollie.com/v2/payments/${paymentId}/refunds`,
            {
              method: 'GET',
              headers: {
                Authorization: `Bearer ${apiKey}`
              }
            }
          );
          if (!refundsResponse.ok) {
            throw new Error(`Mollie refunds could not be loaded (${refundsResponse.status})`);
          }
          const refunds = (await refundsResponse.json()) as MollieRefundsResponse;
          await syncMollieRefunds(
            order,
            paymentId,
            refunds._embedded?.refunds ?? [],
            connection
          );
          await updateRefundStatus(order.order_id, connection);
        } else {
          await updatePaymentStatus(order.order_id, 'paid', connection);

          await insert('order_activity')
            .given({
              order_activity_order_id: order.order_id,
              comment: `Customer paid by using Mollie.`
            })
            .execute(connection);

          await emit('order_placed', { ...order });
        }
        break;
      case 'expired':
      case 'failed':
        debug('payment expired or failed status received');
        await updatePaymentStatus(order.order_id, 'canceled', connection);
        await insert('order_activity')
          .given({
            order_activity_order_id: order.order_id,
            comment: `Payment was expired or failed`
          })
          .execute(connection);
        break;
      case 'authorized':
        break;
      case 'canceled':
        debug('payment canceled status received');
        await updatePaymentStatus(order.order_id, 'canceled', connection);
        await insert('order_activity')
          .given({
            order_activity_order_id: order.order_id,
            comment: `Customer canceled the payment.`
          })
          .execute(connection);
        break;
      default:
        debug(`Unhandled mollie status type ${payment.status}`);
    }

    await commit(connection);
    response.json({ received: true });
  } catch (err) {
    error(err);
    await rollback(connection);
    response.status(400).send(`Webhook Error: ${(err as Error).message}`);
  }
};
