import type { PoolClient } from '@evershop/postgres-query-builder';

/**
 * Gives an order line's seats back: lowers the order's seat hold on the
 * line's variant (an order holds one inventory_reservation row per line) and,
 * like the order-placed trigger in reverse, restores the legacy
 * product_inventory.qty for products that manage stock.
 *
 * `seats` defaults to the whole line; a cancelled registration gives back
 * only its own seat (GLOSSARY: Cancelled registration).
 */
export async function releaseOrderLineSeats(
  orderItemId: number,
  connection: PoolClient,
  seats?: number
): Promise<void> {
  const { rows: lines } = await connection.query(
    `SELECT oi.order_item_order_id, oi.product_id, oi.product_variant_id, oi.qty, ii.inventory_item_id
     FROM order_item oi
     LEFT JOIN inventory_item ii ON ii.variant_id = oi.product_variant_id
     WHERE oi.order_item_id = $1`,
    [orderItemId]
  );
  const line = lines[0];
  if (!line) {
    return;
  }
  const released = seats ?? (Number(line.qty) || 0);
  let toRelease = released;
  if (line.inventory_item_id) {
    const { rows: holds } = await connection.query(
      `SELECT inventory_reservation_id, seats_held FROM inventory_reservation
       WHERE order_id = $1 AND inventory_item_id = $2
       ORDER BY inventory_reservation_id DESC
       FOR UPDATE`,
      [line.order_item_order_id, line.inventory_item_id]
    );
    for (const hold of holds) {
      if (toRelease <= 0) break;
      const held = Number(hold.seats_held);
      if (held <= toRelease) {
        await connection.query(
          `DELETE FROM inventory_reservation WHERE inventory_reservation_id = $1`,
          [hold.inventory_reservation_id]
        );
        toRelease -= held;
      } else {
        await connection.query(
          `UPDATE inventory_reservation SET seats_held = seats_held - $2 WHERE inventory_reservation_id = $1`,
          [hold.inventory_reservation_id, toRelease]
        );
        toRelease = 0;
      }
    }
  }
  await connection.query(
    `UPDATE product_inventory SET qty = qty + $2
     WHERE product_inventory_product_id = $1 AND manage_stock = TRUE`,
    [line.product_id, released]
  );
}
