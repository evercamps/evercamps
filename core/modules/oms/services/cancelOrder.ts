import {
  commit,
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

// Kept here for the WooCommerce importer, which imports them from this file.
export { cancelOrderRegistrations, releaseOrderSeats } from './releaseCancelledOrder.js';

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

    // A cancelled order is final; a refunded (formerly closed) one was paid
    if (order.status === 'canceled' || order.status === 'closed') {
      throw new Error('Order is not cancelable at this status');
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
    // The order becoming cancelled gives back its seats and cancels its
    // registrations (releaseCancelledOrder, hooked on the status change).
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
