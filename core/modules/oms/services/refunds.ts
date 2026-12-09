import { insert, select } from '@evershop/postgres-query-builder';
import type { PoolClient } from '@evershop/postgres-query-builder';
import type { Pool } from 'pg';
import { updatePaymentStatus } from './updatePaymentStatus.js';

// Refunds (GLOSSARY: Refund, Net paid; ADR-0013). A paid order is never
// cancelled: its registrations are, and money paid back is recorded as
// `refund` payment transactions on the order. The payment status follows
// from them: paid, partial_refunded or refunded.

/** Payment statuses of an order that was paid, whatever was refunded since */
export const PAID_PAYMENT_STATUSES = ['paid', 'partial_refunded', 'refunded'];

export function isPaidOrder(order: { payment_status?: unknown } | null | undefined): boolean {
  return !!order && PAID_PAYMENT_STATUSES.includes(String(order.payment_status));
}

/** Round to cents */
export function cents(value: number): number {
  return Math.round(value * 100) / 100;
}

/**
 * Reads an amount the organiser typed: a decimal point or comma, at most two
 * decimals. Returns null for anything else.
 */
export function parseAmount(input: unknown): number | null {
  if (typeof input === 'number') {
    return Number.isFinite(input) ? cents(input) : null;
  }
  if (typeof input !== 'string') {
    return null;
  }
  const text = input.trim().replace(',', '.');
  if (!/^\d+(\.\d{1,2})?$/.test(text)) {
    return null;
  }
  return cents(Number(text));
}

/** The payment status of a paid order after refunds */
export function refundPaymentStatus(paid: number, refunded: number): string {
  if (cents(refunded) <= 0) {
    return 'paid';
  }
  return cents(paid - refunded) <= 0 ? 'refunded' : 'partial_refunded';
}

type Queryable = PoolClient | Pool;

/** Everything refunded on the order */
export async function getRefundedAmount(orderId: number, connection: Queryable): Promise<number> {
  const { rows } = await connection.query(
    `SELECT COALESCE(SUM(amount), 0) AS refunded
     FROM payment_transaction
     WHERE payment_transaction_order_id = $1 AND payment_action = 'refund'`,
    [orderId]
  );
  return cents(Number(rows[0].refunded));
}

/**
 * What the customer paid minus everything refunded. A paid order is always
 * paid in full, so what was paid is its grand total; an unpaid order has
 * nothing paid.
 */
export async function getNetPaid(
  order: { order_id: number; grand_total: unknown; payment_status: unknown },
  connection: Queryable
): Promise<number> {
  if (!isPaidOrder(order)) {
    return 0;
  }
  const refunded = await getRefundedAmount(order.order_id, connection);
  return Math.max(0, cents(Number(order.grand_total) - refunded));
}

export class RefundError extends Error {}

/**
 * Checks a refund before it is made: the order is paid, and the amount is
 * more than zero and at most the net paid. Returns the amount, read as
 * parseAmount does.
 */
export async function validateRefund(
  order: { order_id: number; grand_total: unknown; payment_status: unknown } | null,
  amountInput: unknown,
  connection: Queryable
): Promise<number> {
  if (!order || !isPaidOrder(order)) {
    throw new RefundError('Only a paid order can be refunded');
  }
  const amount = parseAmount(amountInput);
  if (amount === null || amount <= 0) {
    throw new RefundError('Enter an amount of more than 0, with at most two decimals');
  }
  const netPaid = await getNetPaid(order, connection);
  if (amount > netPaid) {
    throw new RefundError(`The refund can be at most the net paid amount (${netPaid.toFixed(2)})`);
  }
  return amount;
}

/**
 * Sets the payment status from the refunds now on the order. A closed or
 * cancelled order keeps its status (a closed order refuses any change); the
 * summary still shows the refunds as they are.
 */
export async function updateRefundStatus(orderId: number, connection: PoolClient): Promise<void> {
  const order = await select()
    .from('order')
    .where('order_id', '=', orderId)
    .load(connection, false);
  if (!order || !isPaidOrder(order) || order.status === 'closed' || order.status === 'canceled') {
    return;
  }
  const refunded = await getRefundedAmount(order.order_id, connection);
  const status = refundPaymentStatus(Number(order.grand_total), refunded);
  if (status !== order.payment_status) {
    await updatePaymentStatus(order.order_id, status, connection);
  }
}

/**
 * Records a refund the organiser paid back themselves, for an order paid
 * offline (cash on delivery, or an admin order paid offline). Runs in the
 * caller's transaction.
 */
export async function recordOfflineRefund(
  orderId: number,
  amountInput: unknown,
  note: string | undefined,
  connection: PoolClient
): Promise<number> {
  const order = await select()
    .from('order')
    .where('order_id', '=', orderId)
    .load(connection, false);
  const amount = await validateRefund(order, amountInput, connection);
  await insert('payment_transaction')
    .given({
      payment_transaction_order_id: order.order_id,
      amount,
      currency: order.currency,
      payment_action: 'refund',
      transaction_type: 'offline',
      additional_information: JSON.stringify({ note: note || null })
    })
    .execute(connection, false);
  await insert('order_activity')
    .given({
      order_activity_order_id: order.order_id,
      comment: `Refund recorded: ${amount.toFixed(2)} ${order.currency}${note ? ` (${note})` : ''}`,
      customer_notified: 0
    })
    .execute(connection, false);
  await updateRefundStatus(order.order_id, connection);
  return amount;
}
