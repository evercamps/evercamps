import type { PoolClient } from '@evershop/postgres-query-builder';
import { getConfig } from '../../../lib/util/getConfig.js';
import { MANUAL_PAYMENT_METHOD } from '../../checkout/services/manualPayment.js';
import { addOrderActivity } from './paymentStatuses.js';
import {
  assertRefundable,
  formatMoney,
  loadRefundSummary,
  parseRefundAmount,
  paymentStatusAfterRefunds,
  recordRefund,
  RefundError
} from './refunds.js';
import { updatePaymentStatus } from './updatePaymentStatus.js';

/**
 * Records a refund on an admin order (payment method `manual`, ADR-0010) that
 * the organiser paid back outside the app, in cash or by bank transfer (#272).
 * No money moves through the app: this writes a confirmed refund row, sets
 * the payment status to refunded or partial_refunded and logs it on the order.
 * Cash on delivery gets no refund for now. Runs in the caller's transaction.
 */
export async function refundOffline(
  orderUuid: string,
  input: { amount?: unknown; note?: unknown },
  connection: PoolClient
): Promise<{ amount: number; amountText: string; paymentStatus: string }> {
  const { rows } = await connection.query(
    `SELECT order_id, payment_method, payment_status, currency
     FROM "order" WHERE uuid = $1 FOR UPDATE`,
    [orderUuid]
  );
  const order = rows[0];
  if (!order) {
    throw new RefundError('Order not found');
  }
  if (order.payment_method !== MANUAL_PAYMENT_METHOD) {
    throw new RefundError('Only an admin order can be refunded here');
  }

  const amount = parseRefundAmount(input.amount);
  const summary = await loadRefundSummary(order.order_id, connection);
  assertRefundable(order, summary, amount);

  const note = typeof input.note === 'string' ? input.note.trim() : '';
  await recordRefund(connection, {
    orderId: order.order_id,
    amount,
    status: 'confirmed',
    transactionType: 'offline',
    additionalInformation: note ? JSON.stringify({ note }) : null
  });

  const paymentStatus = paymentStatusAfterRefunds(await loadRefundSummary(order.order_id, connection));
  await updatePaymentStatus(order.order_id, paymentStatus, connection);

  const money = formatMoney(amount, order.currency, getConfig('shop.language', 'en'));
  await addOrderActivity(
    order.order_id,
    `Refunded ${money} offline${note ? `: ${note}` : ''}`,
    connection
  );
  return { amount, amountText: money, paymentStatus };
}
