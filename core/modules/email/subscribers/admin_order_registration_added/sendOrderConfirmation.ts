import { error } from '../../../../lib/log/logger.js';
import { sendOrderConfirmation } from '../../services/orderEmails.js';

/**
 * An organiser added a registration to an open order (ADR-0010): with
 * "Notify customer" ticked the customer gets the order confirmation again,
 * with every line and the new amount. Sent once per added line.
 */
export default async function sendOrderConfirmationAgain(data: {
  order_id?: number;
  order_item_id?: number;
  notify_customer?: boolean;
}) {
  try {
    if (!data?.order_id || !data.order_item_id || data.notify_customer === false) {
      return;
    }
    await sendOrderConfirmation(Number(data.order_id), {
      idempotencyKey: `order_confirmation:order:${Number(data.order_id)}:line:${Number(data.order_item_id)}`
    });
  } catch (e) {
    error(e);
  }
}
