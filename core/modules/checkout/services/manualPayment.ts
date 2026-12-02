// The payment method of orders an organiser creates in the admin (ADR-0010).
// It is never offered in the storefront (it isn't registered as a checkout
// payment method); only a cart built by the admin may use it, and the offline
// capture accepts it next to cash on delivery.

export const MANUAL_PAYMENT_METHOD = 'manual';

/** How the payment method of an admin order shows in the order list and on the order */
export const MANUAL_PAYMENT_METHOD_NAME = 'Admin order (offline payment)';

/** Payment methods the offline capture ("Paid offline") accepts */
export const OFFLINE_CAPTURE_METHODS = ['cod', MANUAL_PAYMENT_METHOD];

/**
 * An open order (GLOSSARY): created in the admin and not paid yet. Only open
 * orders change after they are placed: registrations of the same customer can
 * be added to them or taken off.
 */
export function isOpenOrder(order: {
  payment_method?: unknown;
  payment_status?: unknown;
  status?: unknown;
} | null | undefined): boolean {
  return (
    !!order &&
    order.payment_method === MANUAL_PAYMENT_METHOD &&
    order.payment_status === 'pending' &&
    order.status !== 'canceled' &&
    order.status !== 'closed'
  );
}
