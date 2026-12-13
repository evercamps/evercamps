import type { PoolClient } from '@evershop/postgres-query-builder';
import { hookable } from '../../../../lib/util/hookable.js';
import { isOpenOrder } from '../../../checkout/services/manualPayment.js';
import { recalculateOrderTotals } from '../../../oms/services/recalculateOrderTotals.js';
import { releaseOrderLineSeats } from '../../../oms/services/releaseOrderLineSeats.js';
import { variantLabelSql } from '../../../catalog/services/product/variantLabel.js';
import {
  type CancelReason,
  cancelReasonLabel,
  ORGANISER_CANCEL_REASONS,
  TAKEN_OFF
} from '../cancelReasons.js';
import { AdminRegistrationOrderError } from './errors.js';
import {
  addOrderActivity,
  describeRegistration,
  inTransaction
} from './shared.js';
import type { AdminServiceOptions } from './addRegistrationAsOrder.js';

/**
 * What cancelling a single registration does depends on its order
 * (GLOSSARY: Cancelled registration, ADR-0015):
 * - `take_off`: an open order (ADR-0010), not paid yet. The organiser edits
 *   it: the line is taken off, the total recalculated and the seat given
 *   back. No reason is asked;
 * - `cancel`: a paid order (also when refunded). Only the registration is
 *   cancelled, with a reason, and its seat given back; the order and its
 *   money don't change;
 * - `order_not_paid`: any other order that is not paid yet, such as a
 *   storefront order waiting for its payment. Refused: the organiser cancels
 *   the order, which cancels its registrations;
 * - `delete`: a registration from before ADR-0010 without an order is deleted.
 */
export type TakeOffMode = 'take_off' | 'cancel' | 'order_not_paid' | 'delete';

/** Payment statuses of a paid order, also after a refund */
const PAID_STATUSES = ['paid', 'authorized', 'partial_refunded', 'refunded'];

/** What cancelling one registration on this order does */
export function takeOffModeFor(order: Record<string, any>): Exclude<TakeOffMode, 'delete'> {
  if (isOpenOrder(order)) return 'take_off';
  if (PAID_STATUSES.includes(order.payment_status)) return 'cancel';
  return 'order_not_paid';
}

export interface TakeOffPlan {
  mode: TakeOffMode;
  registrationId: number;
  order: {
    orderId: number;
    uuid: string;
    orderNumber: string;
  } | null;
  /** The registration, described for the organiser */
  registration: string | null;
  /** No other active registration is left on the open order */
  lastActive: boolean;
  /** The reasons the organiser chooses from (mode `cancel`) */
  reasons: { value: string; label: string }[];
}

const reasonOptions = () =>
  ORGANISER_CANCEL_REASONS.map((value) => ({ value, label: cancelReasonLabel(value)! }));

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
    `SELECT r.registration_id, oir.first_name, oir.last_name, oi.product_name,
            ${variantLabelSql('oi.product_variant_id')} AS variant_label
     FROM order_item oi
     JOIN order_item_registration oir ON oir.order_item_id = oi.order_item_id
     JOIN registration r ON r.registration_id = oir.registration_id
     WHERE oi.order_item_order_id = $1 AND r.status <> 'canceled'
     ORDER BY oi.order_item_id`,
    [orderId]
  );
  return rows.map((r: any) => ({
    registrationId: r.registration_id,
    description: describeRegistration(r.first_name, r.last_name, r.product_name, r.variant_label)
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
        registration: null,
        lastActive: false,
        reasons: []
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
  const self = active.find((a) => a.registrationId === registration.registration_id);
  const mode = takeOffModeFor(order);
  return {
    plan: {
      mode,
      registrationId: registration.registration_id,
      order: {
        orderId: order.order_id,
        uuid: order.uuid,
        orderNumber: String(order.order_number)
      },
      registration: self?.description ?? null,
      lastActive:
        mode === 'take_off' &&
        active.every((a) => a.registrationId === registration.registration_id),
      reasons: mode === 'cancel' ? reasonOptions() : []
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

/** Why the organiser cancels: one of the reasons, and an optional note */
export interface Cancellation {
  reason: string;
  note?: string | null;
}

async function takeRegistrationOffFunc(
  registrationUuid: string,
  cancellation: Cancellation,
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

  if (plan.mode === 'order_not_paid') {
    throw new AdminRegistrationOrderError(
      'ORDER_NOT_PAID',
      `Order #${plan.order?.orderNumber} is not paid yet. Cancel the order instead: that cancels its registrations.`,
      { order: plan.order }
    );
  }

  if (plan.mode === 'take_off') {
    // An open order is edited before payment: the line goes, the total drops
    await connection.query(
      `UPDATE registration
       SET status = 'canceled', canceled_at = NOW(), cancel_reason = $2, cancel_note = NULL
       WHERE registration_id = $1`,
      [registration.registration_id, TAKEN_OFF]
    );
    await releaseOrderLineSeats(Number(registration.order_item_id), connection, 1);
    await recalculateOrderTotals(order!.order_id, connection);
    await addOrderActivity(
      connection,
      order!.order_id,
      `Registration taken off the open order: ${plan.registration}`
    );
    return plan;
  }

  // A paid order: only this registration, with a reason; the order and its
  // money don't change (a refund is a separate step on the order page)
  if (!ORGANISER_CANCEL_REASONS.includes(cancellation.reason as CancelReason)) {
    throw new AdminRegistrationOrderError('INVALID_INPUT', 'Choose why the registration is cancelled');
  }
  const note = cancellation.note?.trim() || null;
  await connection.query(
    `UPDATE registration
     SET status = 'canceled', canceled_at = NOW(), cancel_reason = $2, cancel_note = $3
     WHERE registration_id = $1`,
    [registration.registration_id, cancellation.reason, note]
  );
  await releaseOrderLineSeats(Number(registration.order_item_id), connection, 1);
  const why = `${cancelReasonLabel(cancellation.reason)}${note ? `: ${note}` : ''}`;
  await addOrderActivity(
    connection,
    order!.order_id,
    `Registration cancelled in the admin: ${plan.registration} (${why}). The order was not changed.`
  );
  return plan;
}

/**
 * Cancels one registration, as its order allows (see TakeOffMode). The order
 * is never cancelled with it. A registration without an order is deleted.
 */
export async function takeRegistrationOff(
  registrationUuid: string,
  options: AdminServiceOptions = {},
  cancellation: Cancellation = { reason: '' }
): Promise<TakeOffPlan> {
  return inTransaction(options.connection, (connection) =>
    hookable(takeRegistrationOffFunc, { registrationUuid })(registrationUuid, cancellation, connection)
  );
}
