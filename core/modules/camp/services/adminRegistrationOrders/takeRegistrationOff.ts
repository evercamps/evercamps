import type { PoolClient } from '@evershop/postgres-query-builder';
import { hookable } from '../../../../lib/util/hookable.js';
import { isOpenOrder } from '../../../checkout/services/manualPayment.js';
import cancelOrder from '../../../oms/services/cancelOrder.js';
import { recalculateOrderTotals } from '../../../oms/services/recalculateOrderTotals.js';
import { releaseOrderLineSeats } from '../../../oms/services/releaseOrderLineSeats.js';
import { AdminRegistrationOrderError } from './errors.js';
import {
  addOrderActivity,
  describeRegistration,
  inTransaction
} from './shared.js';
import type { AdminServiceOptions } from './addRegistrationAsOrder.js';

/**
 * What taking a registration off does:
 * - `take_off`: only this registration is cancelled, the open order stays;
 * - `cancel_order`: the whole order is cancelled (a paid or storefront order,
 *   or the last registration of an open order);
 * - `delete`: a registration from before ADR-0010 without an order is deleted.
 */
export type TakeOffMode = 'take_off' | 'cancel_order' | 'delete';

export interface TakeOffPlan {
  mode: TakeOffMode;
  registrationId: number;
  order: { orderId: number; uuid: string; orderNumber: string } | null;
  /** Every registration that is cancelled with it, for the confirmation */
  cancelledRegistrations: string[];
}

interface RegistrationLink {
  registration_id: number;
  uuid: string;
  status: string;
  order_item_id: number | null;
  order_id: number | null;
}

async function loadRegistration(
  connection: PoolClient,
  registrationUuid: string,
  lock: boolean
): Promise<RegistrationLink> {
  const { rows } = await connection.query(
    `SELECT r.registration_id, r.uuid, r.status, oir.order_item_id, oi.order_item_order_id AS order_id
     FROM registration r
     LEFT JOIN order_item_registration oir ON oir.registration_id = r.registration_id
     LEFT JOIN order_item oi ON oi.order_item_id = oir.order_item_id
     WHERE r.uuid::text = $1
     LIMIT 1
     ${lock ? 'FOR UPDATE OF r' : ''}`,
    [registrationUuid]
  );
  if (!rows[0]) {
    throw new AdminRegistrationOrderError('NOT_FOUND', 'Registration not found');
  }
  return rows[0];
}

/** Active registrations of the order, described for the organiser */
async function activeRegistrationsOf(
  connection: PoolClient,
  orderId: number
): Promise<{ registrationId: number; description: string }[]> {
  const { rows } = await connection.query(
    `SELECT r.registration_id, oir.first_name, oir.last_name, oi.product_name, pv.title AS variant_title
     FROM order_item oi
     JOIN order_item_registration oir ON oir.order_item_id = oi.order_item_id
     JOIN registration r ON r.registration_id = oir.registration_id
     LEFT JOIN product_variant pv ON pv.product_variant_id = oi.product_variant_id
     WHERE oi.order_item_order_id = $1 AND r.status <> 'canceled'
     ORDER BY oi.order_item_id`,
    [orderId]
  );
  return rows.map((r: any) => ({
    registrationId: r.registration_id,
    description: describeRegistration(r.first_name, r.last_name, r.product_name, r.variant_title)
  }));
}

async function planFor(connection: PoolClient, registration: RegistrationLink): Promise<{
  plan: TakeOffPlan;
  order: Record<string, any> | null;
}> {
  if (!registration.order_id) {
    return {
      plan: {
        mode: 'delete',
        registrationId: registration.registration_id,
        order: null,
        cancelledRegistrations: []
      },
      order: null
    };
  }
  if (registration.status === 'canceled') {
    throw new AdminRegistrationOrderError('ALREADY_CANCELLED', 'This registration is already cancelled');
  }
  const { rows } = await connection.query(`SELECT * FROM "order" WHERE order_id = $1`, [
    registration.order_id
  ]);
  const order = rows[0];
  const active = await activeRegistrationsOf(connection, order.order_id);
  const others = active.filter((a) => a.registrationId !== registration.registration_id);
  const self = active.filter((a) => a.registrationId === registration.registration_id);
  const takeOff = isOpenOrder(order) && others.length > 0;
  return {
    plan: {
      mode: takeOff ? 'take_off' : 'cancel_order',
      registrationId: registration.registration_id,
      order: { orderId: order.order_id, uuid: order.uuid, orderNumber: String(order.order_number) },
      cancelledRegistrations: (takeOff ? self : active).map((a) => a.description)
    },
    order
  };
}

/** What taking the registration off would do, for the confirmation */
export async function previewTakeRegistrationOff(
  registrationUuid: string,
  options: AdminServiceOptions = {}
): Promise<TakeOffPlan> {
  return inTransaction(options.connection, async (connection) => {
    const registration = await loadRegistration(connection, registrationUuid, false);
    return (await planFor(connection, registration)).plan;
  });
}

async function takeRegistrationOffFunc(
  registrationUuid: string,
  connection: PoolClient
): Promise<TakeOffPlan> {
  const registration = await loadRegistration(connection, registrationUuid, true);
  if (registration.order_id) {
    // Lock the order so a concurrent add or take-off sees this one
    await connection.query(`SELECT order_id FROM "order" WHERE order_id = $1 FOR UPDATE`, [
      registration.order_id
    ]);
  }
  const { plan, order } = await planFor(connection, registration);

  if (plan.mode === 'delete') {
    // A registration from before ADR-0010: deleted as before
    await connection.query(`DELETE FROM registration WHERE registration_id = $1`, [
      registration.registration_id
    ]);
    return plan;
  }

  if (plan.mode === 'cancel_order') {
    await cancelOrder(order!.uuid, 'registration taken off in the admin', connection);
    return plan;
  }

  // Open order with other registrations: cancel only this one
  await connection.query(
    `UPDATE registration SET status = 'canceled', canceled_at = NOW() WHERE registration_id = $1`,
    [registration.registration_id]
  );
  await releaseOrderLineSeats(Number(registration.order_item_id), connection);
  await recalculateOrderTotals(order!.order_id, connection);
  await addOrderActivity(
    connection,
    order!.order_id,
    `Registration taken off in the admin: ${plan.cancelledRegistrations.join(', ')}`
  );
  return plan;
}

/**
 * Takes a registration off (ADR-0010). On an open order only that
 * registration is cancelled, its seat released and the totals recalculated;
 * any other order is cancelled as a whole through the order cancellation; a
 * registration without an order is deleted.
 */
export async function takeRegistrationOff(
  registrationUuid: string,
  options: AdminServiceOptions = {}
): Promise<TakeOffPlan> {
  return inTransaction(options.connection, (connection) =>
    hookable(takeRegistrationOffFunc, { registrationUuid })(registrationUuid, connection)
  );
}
