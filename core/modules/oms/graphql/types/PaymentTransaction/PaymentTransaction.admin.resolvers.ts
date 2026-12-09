import { select } from '@evershop/postgres-query-builder';
import type { Pool, PoolClient } from 'pg';
import { camelCase } from '../../../../../lib/util/camelCase.js';
import { getNetPaid, getRefundedAmount } from '../../../services/refunds.js';

interface Context {
  pool: Pool | PoolClient;
}

interface Order {
  orderId: number;
  grandTotal: unknown;
  paymentStatus: unknown;
}

export default {
  Order: {
    paymentTransactions: async (
      { orderId }: Order,
      _: unknown,
      { pool }: Context
    ) => {
      const items = await select()
        .from('payment_transaction')
        .where('payment_transaction_order_id', '=', orderId)
        .execute(pool);

      return items.map((item) => camelCase(item));
    },
    refundedAmount: ({ orderId }: Order, _: unknown, { pool }: Context) =>
      getRefundedAmount(orderId, pool as Pool),
    netPaid: ({ orderId, grandTotal, paymentStatus }: Order, _: unknown, { pool }: Context) =>
      getNetPaid(
        { order_id: orderId, grand_total: grandTotal, payment_status: paymentStatus },
        pool as Pool
      )
  }
};
