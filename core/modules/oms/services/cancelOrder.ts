import {
  commit,
  execute,
  getConnection,
  insert,
  PoolClient,
  rollback,
  select,
  startTransaction
} from '@evershop/postgres-query-builder';
import { error } from '../../../lib/log/logger.js';
import { pool } from '../../../lib/postgres/connection.js';
import { getConfig } from '../../../lib/util/getConfig.js';
import { hookable } from '../../../lib/util/hookable.js';
import { PaymentStatus, ShipmentStatus } from '../../../types/order.js';
import { ACTIVE_ORDER_LINE_SQL } from './recalculateOrderTotals.js';
import { updatePaymentStatus } from './updatePaymentStatus.js';
import { updateShipmentStatus } from './updateShipmentStatus.js';

function validateStatus(paymentStatus: string, shipmentStatus: string) {
  const shipmentStatusList = getConfig(
    'oms.order.shipmentStatus',
    {}
  ) as Record<string, ShipmentStatus>;
  const paymentStatusList = getConfig(
    'oms.order.paymentStatus',
    {}
  ) as Record<string, PaymentStatus>;

  const paymentStatusConfig = paymentStatusList[paymentStatus];
  const shipmentStatusConfig = shipmentStatusList[shipmentStatus];
  if (
    paymentStatusConfig.isCancelable === false ||
    shipmentStatusConfig.isCancelable === false
  ) {
    return false;
  }

  return true;
}

async function updatePaymentStatusToCancel(
  orderID: number,
  connection: PoolClient
) {
  await updatePaymentStatus(orderID, 'canceled', connection);
}

async function updateShipmentStatusToCancel(
  orderID: number,
  connection: PoolClient
) {
  await updateShipmentStatus(orderID, 'canceled', connection);
}

/**
 * Gives the order's seats back: deletes its inventory_reservation rows (what
 * the availability check counts) and, like the order-placed trigger, restores
 * the legacy product_inventory.qty only for products that manage stock.
 */
export async function releaseOrderSeats(
  orderID: number,
  connection: PoolClient
) {
  await execute(
    connection,
    `DELETE FROM inventory_reservation WHERE order_id = ${Number(orderID)}`
  );
  await execute(
    connection,
    `UPDATE product_inventory pi
     SET qty = pi.qty + oi.qty
     FROM (
       SELECT oi.product_id, SUM(oi.qty) AS qty
       FROM order_item oi
       WHERE oi.order_item_order_id = ${Number(orderID)}
         -- a line taken off an open order already gave its seat back
         AND ${ACTIVE_ORDER_LINE_SQL}
       GROUP BY oi.product_id
     ) oi
     WHERE pi.product_inventory_product_id = oi.product_id
       AND pi.manage_stock = TRUE`
  );
}

/**
 * Cancels exactly the registrations linked to the order through
 * order_item_registration.registration_id. Nothing is matched by name and
 * nothing is deleted: the registration, its order link and the participant
 * stay, so the order still shows who it was for (GLOSSARY: Cancelled
 * registration).
 */
export async function cancelOrderRegistrations(
  orderID: number,
  connection: PoolClient
) {
  await execute(
    connection,
    `UPDATE registration r
     SET status = 'canceled', canceled_at = NOW()
     FROM order_item_registration oir
     JOIN order_item oi ON oi.order_item_id = oir.order_item_id
     WHERE oi.order_item_order_id = ${Number(orderID)}
       AND oir.registration_id = r.registration_id
       AND r.status <> 'canceled'`
  );
}

async function addCancellationActivity(
  orderID: number,
  reason: string | undefined,
  connection: PoolClient
): Promise<void> {
  await insert('order_activity')
    .given({
      order_activity_order_id: orderID,
      comment: `Order canceled ${reason ? `(${reason})` : ''}`,
      customer_notified: 0 // TODO: check config of SendGrid
    })
    .execute(connection, false);
}

async function cancelOrder(
  uuid: string,
  reason: string | undefined,
  conn?: PoolClient
) {
  // With a connection the caller owns the transaction (e.g. the admin taking
  // a registration off an order, ADR-0010).
  const connection = conn ?? (await getConnection(pool));
  try {
    if (!conn) {
      await startTransaction(connection);
    }
    const order = await select()
      .from('order')
      .where('uuid', '=', uuid)
      .load(connection, false);
    if (!order) {
      throw new Error('Order not found');
    }

    const statusCheck = hookable(validateStatus, { order })(
      order.payment_status,
      order.shipment_status
    );

    if (!statusCheck) {
      throw new Error('Order is not cancelable at this status');
    }

    await hookable(updatePaymentStatusToCancel, { order })(
      order.order_id,
      connection
    );
    await hookable(updateShipmentStatusToCancel, { order })(
      order.order_id,
      connection
    );
    await hookable(addCancellationActivity, { order })(
      order.order_id,
      reason,
      connection
    );
    await hookable(releaseOrderSeats, { order })(order.order_id, connection);
    await hookable(cancelOrderRegistrations, { order })(
      order.order_id,
      connection
    );
    if (!conn) {
      await commit(connection);
    }
  } catch (err) {
    error(err);
    if (!conn) {
      await rollback(connection);
    }
    throw err;
  }
}

/**
 * Cancels an order by its UUID and adds a cancellation reason.
 * @param uuid - The UUID of the order to cancel.
 * @param reason - The reason for cancellation.
 * @returns A promise that resolves when the order is canceled.
 */
export default async (
  uuid: string,
  reason: string | undefined,
  connection?: PoolClient
) => {
  await hookable(cancelOrder, { uuid })(uuid, reason, connection);
};
