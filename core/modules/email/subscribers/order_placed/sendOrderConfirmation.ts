import { error } from '../../../../lib/log/logger.js';
import { sendOrderConfirmation } from '../../services/orderEmails.js';

export default async function sendOrderConfirmationSubscriber(data: {
  order_id?: number;
  created_by_admin?: boolean;
  notify_customer?: boolean;
  status?: string;
}) {
  try {
    if (!data?.order_id) {
      return;
    }
    // A payment that arrives after the order was cancelled leaves it
    // cancelled (#273): it was never a placed order for the customer or the
    // organiser, only money to refund
    if (data.status === 'canceled') {
      return;
    }
    // An organiser may untick "Notify customer" for an admin order (ADR-0010)
    if (data.created_by_admin === true && data.notify_customer === false) {
      return;
    }
    await sendOrderConfirmation(Number(data.order_id));
  } catch (e) {
    error(e);
  }
}
