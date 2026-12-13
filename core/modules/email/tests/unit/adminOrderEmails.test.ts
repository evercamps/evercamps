import { beforeEach, describe, expect, it, jest } from '@jest/globals';

// Emails for orders an organiser creates in the admin (ADR-0010): the
// customer's order confirmation only with "Notify customer", never the
// organiser's new-order email, and the confirmation again (once per added
// line) when a registration is added to an open order.

const sent: { kind: string; orderId: number; options?: unknown }[] = [];
jest.unstable_mockModule('../../services/orderEmails.js', () => ({
  sendOrderConfirmation: async (orderId: number, options?: unknown) => {
    sent.push({ kind: 'confirmation', orderId, options });
    return { status: 'sent' };
  },
  sendAdminNewOrder: async (orderId: number) => {
    sent.push({ kind: 'admin', orderId });
  },
  sendOrderCanceled: async () => ({ status: 'sent' })
}));

const { default: sendOrderConfirmation } = await import(
  '../../subscribers/order_placed/sendOrderConfirmation.js'
);
const { default: sendAdminNewOrder } = await import('../../subscribers/order_placed/sendAdminNewOrder.js');
const { default: sendAgain } = await import(
  '../../subscribers/admin_order_registration_added/sendOrderConfirmation.js'
);

beforeEach(() => {
  sent.length = 0;
});

describe('order_placed', () => {
  it('sends both emails for a storefront order', async () => {
    await sendOrderConfirmation({ order_id: 7 });
    await sendAdminNewOrder({ order_id: 7 });
    expect(sent.map((s) => s.kind)).toEqual(['confirmation', 'admin']);
  });

  it('sends only the confirmation for an admin order with notify on', async () => {
    const event = { order_id: 8, created_by_admin: true, notify_customer: true };
    await sendOrderConfirmation(event);
    await sendAdminNewOrder(event);
    expect(sent.map((s) => s.kind)).toEqual(['confirmation']);
  });

  it('sends nothing when payment arrives for a cancelled order (#273)', async () => {
    const event = { order_id: 11, status: 'canceled' };
    await sendOrderConfirmation(event);
    await sendAdminNewOrder(event);
    expect(sent).toEqual([]);
  });

  it('sends nothing for an admin order with notify off', async () => {
    const event = { order_id: 9, created_by_admin: true, notify_customer: false };
    await sendOrderConfirmation(event);
    await sendAdminNewOrder(event);
    expect(sent).toEqual([]);
  });
});

describe('admin_order_registration_added', () => {
  it('sends the confirmation again, once per added line', async () => {
    await sendAgain({ order_id: 10, order_item_id: 31, notify_customer: true });
    expect(sent).toEqual([
      {
        kind: 'confirmation',
        orderId: 10,
        options: { idempotencyKey: 'order_confirmation:order:10:line:31' }
      }
    ]);
  });

  it('sends nothing with notify off', async () => {
    await sendAgain({ order_id: 10, order_item_id: 32, notify_customer: false });
    expect(sent).toEqual([]);
  });
});
