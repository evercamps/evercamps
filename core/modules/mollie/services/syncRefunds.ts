import type { PoolClient } from '@evershop/postgres-query-builder';
import { addOrderActivity } from '../../oms/services/paymentStatuses.js';
import {
  loadRefundSummary,
  paymentStatusAfterRefunds,
  recordRefund,
  type RefundStatus
} from '../../oms/services/refunds.js';
import { updatePaymentStatus } from '../../oms/services/updatePaymentStatus.js';

export interface MollieRefund {
  id: string;
  status: string;
  amount: { value: string; currency: string };
}

/**
 * A Mollie refund's status as a refund row's: refunded is confirmed; failed
 * and canceled paid nothing back; queued, pending and processing still wait.
 */
export function refundStatusFromMollie(status: string): RefundStatus {
  if (status === 'refunded') return 'confirmed';
  if (status === 'failed' || status === 'canceled') return 'failed';
  return 'pending';
}

/**
 * Brings an order's refund rows in step with the refunds Mollie reports for
 * its payment (#272): called from the webhook, which Mollie calls when a
 * refund's status changes. A refund made in the Mollie dashboard gets a row
 * too. The payment status then follows the confirmed refunds. Runs in the
 * caller's transaction.
 */
export async function syncMollieRefunds(
  order: { order_id: number; payment_status: string },
  paymentId: string,
  refunds: MollieRefund[],
  connection: PoolClient
): Promise<void> {
  for (const refund of refunds) {
    const status = refundStatusFromMollie(refund.status);
    const text = `${refund.amount.value} ${refund.amount.currency}`;
    const { rows } = await connection.query(
      `SELECT payment_transaction_id, status FROM payment_transaction
       WHERE payment_transaction_order_id = $1 AND transaction_id = $2
       FOR UPDATE`,
      [order.order_id, refund.id]
    );
    const row = rows[0];
    if (!row) {
      await recordRefund(connection, {
        orderId: order.order_id,
        amount: Number(refund.amount.value),
        status,
        transactionType: 'online',
        transactionId: refund.id,
        parentTransactionId: paymentId,
        additionalInformation: JSON.stringify(refund)
      });
      await addOrderActivity(
        order.order_id,
        `Refund of ${text} made in Mollie (refund id ${refund.id}): ${refund.status}`,
        connection
      );
    } else if (row.status !== status) {
      await connection.query(
        `UPDATE payment_transaction SET status = $2 WHERE payment_transaction_id = $1`,
        [row.payment_transaction_id, status]
      );
      await addOrderActivity(
        order.order_id,
        status === 'confirmed'
          ? `Mollie confirmed the refund of ${text} (refund id ${refund.id})`
          : `Refund of ${text} ${status === 'failed' ? 'failed' : 'is pending again'} in Mollie (refund id ${refund.id}): ${refund.status}`,
        connection
      );
    }
  }

  const paymentStatus = paymentStatusAfterRefunds(await loadRefundSummary(order.order_id, connection));
  if (paymentStatus !== order.payment_status) {
    await updatePaymentStatus(order.order_id, paymentStatus, connection);
  }
}
