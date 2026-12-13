import { insert } from '@evershop/postgres-query-builder';
import type { PoolClient } from '@evershop/postgres-query-builder';

/** Payment statuses where money was received */
export const PAID_PAYMENT_STATUSES = ['paid', 'authorized'];

/** Payment statuses of a refund: they never change the order status (#273) */
export const REFUND_PAYMENT_STATUSES = ['refunded', 'partial_refunded'];

/** A note on the order page, for the organiser */
export async function addOrderActivity(
  orderId: number,
  comment: string,
  connection: PoolClient
): Promise<void> {
  await insert('order_activity')
    .given({ order_activity_order_id: orderId, comment, customer_notified: 0 })
    .execute(connection, false);
}
