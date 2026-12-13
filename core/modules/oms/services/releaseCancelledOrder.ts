import type { PoolClient } from '@evershop/postgres-query-builder';
import { ORDER_CANCELLED } from '../../camp/services/cancelReasons.js';
import { releaseOrderLineSeats } from './releaseOrderLineSeats.js';

/**
 * Gives back every seat the order still holds: a line without registrations
 * (e.g. merchandise) gives back its quantity, a line with registrations one
 * seat per registration that is still active (a cancelled one already gave
 * its seat back). Run before cancelOrderRegistrations.
 */
export async function releaseOrderSeats(orderID: number, connection: PoolClient) {
  const { rows } = await connection.query(
    `SELECT oi.order_item_id, oi.qty,
            COUNT(oir.registration_id) AS registrations,
            COUNT(r.registration_id) FILTER (WHERE r.status <> 'canceled') AS active
     FROM order_item oi
     LEFT JOIN order_item_registration oir
       ON oir.order_item_id = oi.order_item_id AND oir.registration_id IS NOT NULL
     LEFT JOIN registration r ON r.registration_id = oir.registration_id
     WHERE oi.order_item_order_id = $1
     GROUP BY oi.order_item_id, oi.qty
     ORDER BY oi.order_item_id`,
    [Number(orderID)]
  );
  for (const row of rows) {
    const seats = Number(row.registrations) > 0 ? Number(row.active) : Number(row.qty) || 0;
    if (seats > 0) {
      await releaseOrderLineSeats(Number(row.order_item_id), connection, seats);
    }
  }
}

/**
 * Cancels every active registration linked to the order, with the reason
 * "Order cancelled"; nothing is deleted, so the order still shows who it was
 * for (GLOSSARY: Cancelled registration).
 */
export async function cancelOrderRegistrations(orderID: number, connection: PoolClient) {
  await connection.query(
    `UPDATE registration r
     SET status = 'canceled', canceled_at = NOW(), cancel_reason = $2
     FROM order_item_registration oir
     JOIN order_item oi ON oi.order_item_id = oir.order_item_id
     WHERE oi.order_item_order_id = $1
       AND oir.registration_id = r.registration_id
       AND r.status <> 'canceled'`,
    [Number(orderID), ORDER_CANCELLED]
  );
}

/**
 * What happens when an order becomes cancelled, whoever cancels it (a
 * payment provider, the organiser): it was never paid, so its seats are given
 * back and its registrations cancelled (GLOSSARY: Cancelled order, #273).
 */
export async function releaseCancelledOrder(orderID: number, connection: PoolClient) {
  await releaseOrderSeats(orderID, connection);
  await cancelOrderRegistrations(orderID, connection);
}
