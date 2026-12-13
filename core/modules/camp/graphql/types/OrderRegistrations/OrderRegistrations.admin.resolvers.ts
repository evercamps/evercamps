import { buildUrl } from '../../../../../lib/router/buildUrl.js';
import { variantLabelSql } from '../../../../catalog/services/product/variantLabel.js';
import { describeRegistration } from '../../../services/adminRegistrationOrders/shared.js';
import { takeOffModeFor } from '../../../services/adminRegistrationOrders/takeRegistrationOff.js';
import { cancelReasonLabel } from '../../../services/cancelReasons.js';

interface Context {
  pool: any;
}

export default {
  OrderItemRegistration: {
    cancelReason: ({ cancelReason }: { cancelReason?: string | null }) => cancelReasonLabel(cancelReason),
    takeOffApi: ({ registrationUuid }: { registrationUuid?: string | null }) =>
      registrationUuid ? buildUrl('takeRegistrationOff', { id: registrationUuid }) : null,
    takeOffPreviewApi: ({ registrationUuid }: { registrationUuid?: string | null }) =>
      registrationUuid ? buildUrl('takeRegistrationOffPreview', { id: registrationUuid }) : null
  },

  Order: {
    registrationTakeOffMode: (order: { paymentMethod?: string; paymentStatus?: string; status?: string }) =>
      takeOffModeFor({
        payment_method: order.paymentMethod,
        payment_status: order.paymentStatus,
        status: order.status
      }),
    activeRegistrations: async ({ orderId }: { orderId: number }, _: unknown, { pool }: Context) => {
      const { rows } = await pool.query(
        `SELECT r.uuid::text AS registration_uuid, p.uuid::text AS participant_uuid,
                oir.first_name, oir.last_name, oi.product_name,
                ${variantLabelSql('oi.product_variant_id')} AS variant_label
         FROM order_item oi
         JOIN order_item_registration oir ON oir.order_item_id = oi.order_item_id
         JOIN registration r ON r.registration_id = oir.registration_id
         LEFT JOIN participant p ON p.participant_id = r.registration_participant_id
         WHERE oi.order_item_order_id = $1 AND r.status <> 'canceled'
         ORDER BY oi.order_item_id, oir.order_item_registration_id`,
        [orderId]
      );
      return rows.map((r: any) => ({
        registrationUuid: r.registration_uuid,
        firstName: r.first_name,
        lastName: r.last_name,
        description: describeRegistration(r.first_name, r.last_name, r.product_name, r.variant_label),
        participantEditUrl: r.participant_uuid
          ? buildUrl('participantEdit', { id: r.participant_uuid })
          : null
      }));
    },
    // Refunding never cancels registrations (GLOSSARY: Refund); after a full
    // refund the organiser decides about each (`closed`: refunded before #273)
    refundedWithActiveRegistrations: async (
      { orderId, paymentStatus, status }: { orderId: number; paymentStatus?: string; status?: string },
      _: unknown,
      { pool }: Context
    ) => {
      if (paymentStatus !== 'refunded' && status !== 'closed') {
        return false;
      }
      const { rows } = await pool.query(
        `SELECT EXISTS (
           SELECT 1
           FROM order_item oi
           JOIN order_item_registration oir ON oir.order_item_id = oi.order_item_id
           JOIN registration r ON r.registration_id = oir.registration_id
           WHERE oi.order_item_order_id = $1 AND r.status <> 'canceled'
         ) AS has`,
        [orderId]
      );
      return rows[0]?.has === true;
    },
    hasCancelledRegistration: async ({ orderId }: { orderId: number }, _: unknown, { pool }: Context) => {
      const { rows } = await pool.query(
        `SELECT EXISTS (
           SELECT 1
           FROM order_item oi
           JOIN order_item_registration oir ON oir.order_item_id = oi.order_item_id
           JOIN registration r ON r.registration_id = oir.registration_id
           WHERE oi.order_item_order_id = $1 AND r.status = 'canceled'
         ) AS has`,
        [orderId]
      );
      return rows[0]?.has === true;
    }
  }
};
