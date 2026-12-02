import { insert, select } from '@evershop/postgres-query-builder';
import type { PoolClient } from '@evershop/postgres-query-builder';
import { updatePaymentStatus } from './updatePaymentStatus.js';

/**
 * Records that the whole order was paid offline (cash, bank transfer): the
 * payment status becomes paid, an offline payment transaction for the order
 * total is written and an order activity is logged. Used by the offline
 * capture button (cash on delivery and admin orders) and by an organiser
 * choosing "Paid offline" (ADR-0010). Runs in the caller's transaction.
 */
export async function captureOfflinePayment(
  orderId: number,
  connection: PoolClient,
  comment = 'Customer paid using cash.'
): Promise<void> {
  const order = await select()
    .from('order')
    .where('order_id', '=', orderId)
    .load(connection, false);
  if (!order) {
    throw new Error('Order not found');
  }

  await updatePaymentStatus(order.order_id as number, 'paid', connection);

  await insert('payment_transaction')
    .given({
      payment_transaction_order_id: order.order_id,
      amount: order.grand_total,
      currency: order.currency,
      payment_action: 'capture',
      transaction_type: 'offline'
    })
    .execute(connection, false);

  await insert('order_activity')
    .given({
      order_activity_order_id: order.order_id,
      comment,
      customer_notified: 0
    })
    .execute(connection, false);
}
