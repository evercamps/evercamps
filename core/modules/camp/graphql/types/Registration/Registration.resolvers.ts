import { buildUrl } from '../../../../../lib/router/buildUrl.js';
import { camelCase } from '../../../../../lib/util/camelCase.js';
import { getRegistrationsBaseQuery } from '../../../services/getRegistrationsBaseQuery.js';
import { RegistrationCollection, showsCancelled } from '../../../services/RegistrationCollection.js';
import { select } from '@evershop/postgres-query-builder';
import { getVariantLabel } from '../../../../catalog/services/product/variantLabel.js';
import { cancelReasonLabel } from '../../../services/cancelReasons.js';

// The order a registration comes from (order_item_registration), if any
async function orderOf(
  pool: any,
  registrationId: number
): Promise<{ order_number: string; uuid: string } | null> {
  const { rows } = await pool.query(
    `SELECT o.order_number, o.uuid
     FROM order_item_registration oir
     JOIN order_item oi ON oi.order_item_id = oir.order_item_id
     JOIN "order" o ON o.order_id = oi.order_item_order_id
     WHERE oir.registration_id = $1
     LIMIT 1`,
    [registrationId]
  );
  return rows[0] ? { order_number: String(rows[0].order_number), uuid: rows[0].uuid } : null;
}

export default {
  Query: {
    registration: async (root: unknown, { id }: { id: number }, { pool }: { pool: any }) => {
      const row = await getRegistrationsBaseQuery()
        .where("registration_id", "=", id)
        .load(pool);
      return row ? camelCase(row) : null;
    },
    registrations: async (_: unknown, { filters = [] }: { filters: any[] }, { user }: { user: any }) => {
      const query = getRegistrationsBaseQuery();
      // Cancelled registrations don't hold a place (GLOSSARY): left out
      // unless "Show cancelled" is on.
      if (!showsCancelled(filters)) {
        query.andWhere('registration.status', '=', 'active');
      }
      const root = new RegistrationCollection(query);
      await root.init(filters, !!user);
      return root;
    }
  },
  Registration: {
    cancelReason: (registration: { cancelReason?: string | null }) =>
      cancelReasonLabel(registration.cancelReason),
    product: async (registration: { registrationId: number }, { filters = [] }: { filters: any[] }, { user }: { user: any }, { pool }: { pool: any }) => {
      const row = await getRegistrationsBaseQuery()
        .where("registration_id", "=", registration.registrationId)
        .load(pool);
      return row ? camelCase(row) : null;
    },
    // The registration's own participant row, so its uuid (and editUrl) are
    // the participant's, not the registration's.
    participant: async (registration: { registrationId: number }, _: unknown, { pool }: { pool: any }) => {
      const { rows } = await pool.query(
        `SELECT p.* FROM participant p
         JOIN registration r ON r.registration_participant_id = p.participant_id
         WHERE r.registration_id = $1`,
        [registration.registrationId]
      );
      return rows[0] ? camelCase(rows[0]) : null;
    },
    variantLabel: async (
      registration: {
        productVariantId?: number | null;
        registrationId: number;
        variantLabel?: string | null;
      },
      _: unknown,
      { pool }: { pool: any }
    ) => {
      // Already there when the row came from getRegistrationsBaseQuery
      if (registration.variantLabel !== undefined) {
        return registration.variantLabel;
      }
      let productVariantId = registration.productVariantId;
      
      if (!productVariantId) {
        const registrationRow = await select('product_variant_id')
          .from('registration')
          .where(
            'registration_id',
            '=',
            registration.registrationId
          )
          .load(pool);

        productVariantId =
          registrationRow?.product_variant_id ?? null;
      }

      if (!productVariantId) {
        return null;
      }

      return getVariantLabel(pool, productVariantId);
    },
    deleteApi: (registration: { uuid: string }) => buildUrl('deleteRegistration', { id: registration.uuid }),
    registrationsUrl: async (registration: { registrationId: number }, _: unknown, { pool }: { pool: any }) => {
      const { rows } = await pool.query(
        `SELECT p.uuid AS product_uuid, pv.uuid AS variant_uuid, r.status
         FROM registration r
         JOIN product p ON p.product_id = r.registration_product_id
         LEFT JOIN product_variant pv ON pv.product_variant_id = r.product_variant_id
         WHERE r.registration_id = $1`,
        [registration.registrationId]
      );
      const params = new URLSearchParams();
      if (rows[0]?.product_uuid) params.set('product_uuid', rows[0].product_uuid);
      if (rows[0]?.variant_uuid) params.set('variant_uuid', rows[0].variant_uuid);
      // A cancelled registration is only listed with "Show cancelled" on
      if (rows[0]?.status === 'canceled') params.set('cancelled', '1');
      const query = params.toString();
      return `${buildUrl('registrationGrid')}${query ? `?${query}` : ''}`;
    },
    orderNumber: async (registration: { registrationId: number }, _: unknown, { pool }: { pool: any }) =>
      (await orderOf(pool, registration.registrationId))?.order_number ?? null,
    orderEditUrl: async (registration: { registrationId: number }, _: unknown, { pool }: { pool: any }) => {
      const order = await orderOf(pool, registration.registrationId);
      return order ? buildUrl('orderEdit', { id: order.uuid }) : null;
    },
    takeOffApi: (registration: { uuid: string }) =>
      buildUrl('takeRegistrationOff', { id: registration.uuid }),
    takeOffPreviewApi: (registration: { uuid: string }) =>
      buildUrl('takeRegistrationOffPreview', { id: registration.uuid }),
  }
};
