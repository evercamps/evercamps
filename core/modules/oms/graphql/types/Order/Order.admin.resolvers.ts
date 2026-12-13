import { select } from '@evershop/postgres-query-builder';
import { buildUrl } from '../../../../../lib/router/buildUrl.js';
import { getOrdersBaseQuery } from '../../../services/getOrdersBaseQuery.js';
import { Filter, OrderCollection } from '../../../services/OrderCollection.js';
import { loadRefundSummary } from '../../../services/refunds.js';

interface OrderResolverContext {
  pool: any;
}

interface OrderParent {
  orderId: number;
  uuid: string;
  customerId?: number;
}

interface ShipmentParent {
  orderUuid: string;
  uuid: string;
}

interface OrderArgs {
  filters?: Filter[];
}

export default {
  Query: {
    orders: async (
      _: unknown,
      { filters = [] }: OrderArgs
    ): Promise<OrderCollection> => {
      const query = getOrdersBaseQuery();
      const root = new OrderCollection(query);

      await root.init(filters);

      return root;
    }
  },

  Order: {
    customerName: async (
      { customerId }: OrderParent,
      _: unknown,
      { pool }: OrderResolverContext
    ): Promise<string | null> => {
      if (!customerId) return null;
      const customer = await select('full_name')
        .from('customer')
        .where('customer_id', '=', customerId)
        .load(pool);
      const name = typeof customer?.full_name === 'string' ? customer.full_name.trim() : '';
      return name || null;
    },

    editUrl: ({ uuid }: OrderParent): string =>
      buildUrl('orderEdit', { id: uuid }),

    createShipmentApi: ({ uuid }: OrderParent): string =>
      buildUrl('createShipment', { id: uuid }),

    cancelApi: ({ uuid }: OrderParent): string =>
      buildUrl('cancelOrder', { id: uuid }),

    refundApi: ({ uuid }: OrderParent): string =>
      buildUrl('refundOrder', { id: uuid }),

    refunds: async ({ orderId }: OrderParent, _: unknown, { pool }: OrderResolverContext) =>
      (await loadRefundSummary(orderId, pool)).refunds,

    refundPending: async ({ orderId }: OrderParent, _: unknown, { pool }: OrderResolverContext) =>
      (await loadRefundSummary(orderId, pool)).pending > 0,

    refundableAmount: async ({ orderId }: OrderParent, _: unknown, { pool }: OrderResolverContext) =>
      (await loadRefundSummary(orderId, pool)).remaining,

    netPaid: async ({ orderId }: OrderParent, _: unknown, { pool }: OrderResolverContext) => {
      const summary = await loadRefundSummary(orderId, pool);
      return summary.refunds.some((r) => r.status === 'confirmed') ? summary.netPaid : null;
    },

    customerUrl: async (
      { customerId }: OrderParent,
      _: unknown,
      { pool }: OrderResolverContext
    ): Promise<string | null> => {
      const customer = await select()
        .from('customer')
        .where('customer_id', '=', customerId)
        .load(pool);

      return customer
        ? buildUrl('customerEdit', { id: customer.uuid })
        : null;
    }
  },

  Shipment: {
    updateShipmentApi: ({
      orderUuid,
      uuid
    }: ShipmentParent): string =>
      buildUrl('updateShipment', {
        order_id: orderUuid,
        shipment_id: uuid
      })
  }
};