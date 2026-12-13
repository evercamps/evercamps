import { error } from '../../../../lib/log/logger.js';
import { sendAdminNewOrder } from '../../services/orderEmails.js';

export default async function sendAdminNewOrderSubscriber(data: {
  order_id?: number;
  created_by_admin?: boolean;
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
    // The organiser isn't told about an order they created themselves (ADR-0010)
    if (data.created_by_admin === true) {
      return;
    }
    await sendAdminNewOrder(Number(data.order_id));
  } catch (e) {
    error(e);
  }
}
