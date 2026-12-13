import {
  getConnection,
  startTransaction,
  insert,
  commit,
  rollback
} from '@evershop/postgres-query-builder';
import Stripe from 'stripe';
import smallestUnit from 'zero-decimal-currencies';
import type { Response, NextFunction } from 'express';

import { error } from '../../../../lib/log/logger.js';
import { pool } from '../../../../lib/postgres/connection.js';
import { getConfig } from '../../../../lib/util/getConfig.js';
import {
  OK,
  INVALID_PAYLOAD,
  INTERNAL_SERVER_ERROR
} from '../../../../lib/util/httpStatus.js';
import {
  assertRefundable,
  formatMoney,
  loadRefundSummary,
  parseRefundAmount,
  recordRefund,
  RefundError
} from '../../../oms/services/refunds.js';
import { updatePaymentStatus } from '../../../oms/services/updatePaymentStatus.js';
import { getSetting } from '../../../setting/services/setting.js';
import type { EvercampsRequest } from '../../../../types/request.js';

export default async (
  request: EvercampsRequest,
  response: Response,
  next: NextFunction
) => {
  const connection = await getConnection(pool);

  try {
    await startTransaction(connection);

    const { order_id } = request.body;

    // Locked, so two refunds at once can't both pass the remainder check
    const { rows: orders } = await connection.query(
      `SELECT * FROM "order" WHERE order_id = $1 FOR UPDATE`,
      [Number(order_id)]
    );
    const order: any = orders[0];

    if (!order || order.payment_method !== 'stripe') {
      response.status(INVALID_PAYLOAD).json({
        error: {
          status: INVALID_PAYLOAD,
          message: 'Invalid order'
        }
      });
      await rollback(connection);
      return;
    }

    // A refund can't be more than what is left (#272)
    const amount = parseRefundAmount(request.body.amount);
    try {
      assertRefundable(order, await loadRefundSummary(order.order_id, connection), amount);
    } catch (e) {
      if (!(e instanceof RefundError)) throw e;
      response.status(INVALID_PAYLOAD).json({
        error: { status: INVALID_PAYLOAD, message: e.message }
      });
      await rollback(connection);
      return;
    }

    // The payment itself, not an earlier refund of it
    const { rows: payments } = await connection.query(
      `SELECT * FROM payment_transaction
       WHERE payment_transaction_order_id = $1
         AND (payment_action IS NULL OR payment_action <> 'refund')
       ORDER BY payment_transaction_id
       LIMIT 1`,
      [order.order_id]
    );
    const paymentTransaction: any = payments[0];

    if (!paymentTransaction) {
      response.status(INVALID_PAYLOAD).json({
        error: {
          status: INVALID_PAYLOAD,
          message: 'Can not find payment transaction'
        }
      });
      await rollback(connection);
      return;
    }

    const stripeConfig: any = getConfig('system.stripe', {});
    let stripeSecretKey: string;

    if (stripeConfig.secretKey) {
      stripeSecretKey = stripeConfig.secretKey;
    } else {
      stripeSecretKey = await getSetting('stripeSecretKey', '');
    }

    const stripe = new Stripe(stripeSecretKey, {
      apiVersion: '2020-08-27'
    });

    const refund = await stripe.refunds.create({
      payment_intent: paymentTransaction.transaction_id,
      amount: Number(smallestUnit(amount!, order.currency))
    });

    const charge = await stripe.charges.retrieve(
      refund.charge as string
    );

    const status =
      charge.refunded === true ? 'refunded' : 'partial_refunded';

    // Stripe settles the refund straight away: confirmed (#272)
    await recordRefund(connection, {
      orderId: order.order_id,
      amount: amount!,
      status: 'confirmed',
      transactionType: 'online',
      transactionId: refund.id,
      parentTransactionId: paymentTransaction.transaction_id,
      additionalInformation: JSON.stringify(refund)
    });

    await updatePaymentStatus(order.order_id, status, connection);

    const amountText = formatMoney(amount!, order.currency, getConfig('shop.language', 'en'));
    await insert('order_activity')
      .given({
        order_activity_order_id: order.order_id,
        comment: `Refunded ${amountText} with Stripe (refund id ${refund.id})`
      })
      .execute(connection);

    await commit(connection);

    response.status(OK).json({
      data: {
        amount: amount,
        amountText
      }
    });
  } catch (err) {
    error(err);

    await rollback(connection);

    response.status(INTERNAL_SERVER_ERROR).json({
      error: {
        status: INTERNAL_SERVER_ERROR,
        message: err instanceof Error ? err.message : String(err)
      }
    });
  }
};