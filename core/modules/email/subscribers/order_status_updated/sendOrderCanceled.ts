import { select } from '@evershop/postgres-query-builder';
import { error } from '../../../../lib/log/logger.js';
import { pool } from '../../../../lib/postgres/connection.js';
import { sendOrderCanceled } from '../../services/orderEmails.js';

export default async function sendOrderCanceledSubscriber(data: {
  order_id?: number;
  before?: string;
  after?: string;
}) {
  try {
    if (!data?.order_id || data.after !== 'canceled' || data.before === 'canceled') {
      return;
    }
    // Only the organiser's cancellation is emailed (#273): it is the only one
    // that also cancels the shipment. A payment the customer abandoned,
    // which the provider cancels, isn't.
    const order = await select('shipment_status')
      .from('order')
      .where('order_id', '=', Number(data.order_id))
      .load(pool);
    if (order?.shipment_status !== 'canceled') {
      return;
    }
    await sendOrderCanceled(Number(data.order_id));
  } catch (e) {
    error(e);
  }
}
