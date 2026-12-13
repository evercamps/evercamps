import type { PoolClient } from '@evershop/postgres-query-builder';
import { insert } from '@evershop/postgres-query-builder';
import type { Pool } from 'pg';
import { REFUND_PAYMENT_STATUSES } from './paymentStatuses.js';

// Refunds (#272, GLOSSARY "Refund"): money paid back on a paid order. Each
// one is a payment_transaction row with payment_action 'refund', for every
// payment method. A Mollie refund is 'pending' until Mollie's webhook confirms
// it; Stripe and offline refunds are 'confirmed' straight away.

export type RefundStatus = 'pending' | 'confirmed' | 'failed';

/** Payment statuses an order can be refunded from */
export const REFUNDABLE_PAYMENT_STATUSES = ['paid', 'partial_refunded'];

export interface RefundRow {
  amount: number;
  status: RefundStatus;
  note: string | null;
  createdAt: string | null;
}

export interface RefundSummary {
  /** What the customer paid: the order total once it is paid, else 0 */
  paid: number;
  refunds: RefundRow[];
  /** Confirmed refunds */
  refunded: number;
  /** Refunds still waiting for the payment provider */
  pending: number;
  /** What can still be refunded: paid minus confirmed and pending refunds */
  remaining: number;
  /** paid minus confirmed refunds */
  netPaid: number;
}

export class RefundError extends Error {}

const cents = (value: number) => Math.round(value * 100);
const fromCents = (value: number) => value / 100;

/**
 * Reads an amount typed in the admin: "12.50", "12,50" or a number. Null when
 * it isn't a positive amount.
 */
export function parseRefundAmount(value: unknown): number | null {
  const text = typeof value === 'number' ? String(value) : typeof value === 'string' ? value.trim() : '';
  if (!/^\d+([.,]\d{1,2})?$/.test(text)) {
    return null;
  }
  const amount = Number(text.replace(',', '.'));
  return amount > 0 ? amount : null;
}

function noteOf(additionalInformation: unknown): string | null {
  if (typeof additionalInformation !== 'string' || !additionalInformation) {
    return null;
  }
  try {
    const parsed = JSON.parse(additionalInformation);
    return typeof parsed?.note === 'string' && parsed.note ? parsed.note : null;
  } catch {
    return null;
  }
}

/** The refund totals of an order, from its order row and refund rows */
export function summarizeRefunds(
  order: { grand_total: unknown; payment_status: unknown },
  rows: { amount: unknown; status: unknown; additional_information?: unknown; created_at?: unknown }[]
): RefundSummary {
  const isPaid =
    order.payment_status === 'paid' || REFUND_PAYMENT_STATUSES.includes(String(order.payment_status));
  const paid = isPaid ? cents(Number(order.grand_total) || 0) : 0;
  const refunds: RefundRow[] = rows.map((row) => ({
    amount: Number(row.amount) || 0,
    status: (['pending', 'failed'].includes(String(row.status)) ? row.status : 'confirmed') as RefundStatus,
    note: noteOf(row.additional_information),
    createdAt: row.created_at ? new Date(row.created_at as string).toISOString() : null
  }));
  const sum = (status: RefundStatus) =>
    refunds.filter((r) => r.status === status).reduce((total, r) => total + cents(r.amount), 0);
  const refunded = sum('confirmed');
  const pending = sum('pending');
  return {
    paid: fromCents(paid),
    refunds,
    refunded: fromCents(refunded),
    pending: fromCents(pending),
    remaining: fromCents(Math.max(0, paid - refunded - pending)),
    netPaid: fromCents(paid - refunded)
  };
}

/** The payment status that follows from the confirmed refunds */
export function paymentStatusAfterRefunds(summary: RefundSummary): 'paid' | 'partial_refunded' | 'refunded' {
  if (summary.refunded <= 0) return 'paid';
  return cents(summary.refunded) >= cents(summary.paid) ? 'refunded' : 'partial_refunded';
}

/**
 * Checks that `amount` may be refunded on the order: the order is paid (or
 * partly refunded) and the amount is not more than what is left. Throws a
 * RefundError with a message for the organiser otherwise.
 */
export function assertRefundable(
  order: { payment_status: unknown },
  summary: RefundSummary,
  amount: number | null
): asserts amount is number {
  if (!REFUNDABLE_PAYMENT_STATUSES.includes(String(order.payment_status))) {
    throw new RefundError('Only a paid order can be refunded');
  }
  if (amount === null) {
    throw new RefundError('Enter an amount of more than 0, with at most 2 decimals');
  }
  if (summary.remaining <= 0) {
    throw new RefundError(
      summary.pending > 0
        ? 'Nothing is left to refund: a refund is still waiting for confirmation'
        : 'Nothing is left to refund'
    );
  }
  if (cents(amount) > cents(summary.remaining)) {
    throw new RefundError(`A refund can't be more than what is left: ${summary.remaining.toFixed(2)}`);
  }
}

/** The order row and refund rows of an order, summarized */
export async function loadRefundSummary(
  orderId: number,
  connection: PoolClient | Pool
): Promise<RefundSummary> {
  const { rows: orders } = await connection.query(
    `SELECT grand_total, payment_status FROM "order" WHERE order_id = $1`,
    [orderId]
  );
  if (!orders[0]) {
    throw new RefundError('Order not found');
  }
  const { rows } = await connection.query(
    `SELECT amount, status, additional_information, created_at
     FROM payment_transaction
     WHERE payment_transaction_order_id = $1 AND payment_action = 'refund'
     ORDER BY created_at, payment_transaction_id`,
    [orderId]
  );
  return summarizeRefunds(orders[0], rows);
}

/** Writes a refund row; runs in the caller's transaction */
export async function recordRefund(
  connection: PoolClient,
  refund: {
    orderId: number;
    amount: number;
    status: RefundStatus;
    transactionType: 'online' | 'offline';
    transactionId?: string | null;
    parentTransactionId?: string | null;
    additionalInformation?: string | null;
  }
): Promise<void> {
  await insert('payment_transaction')
    .given({
      payment_transaction_order_id: refund.orderId,
      transaction_id: refund.transactionId ?? null,
      parent_transaction_id: refund.parentTransactionId ?? null,
      amount: refund.amount,
      payment_action: 'refund',
      transaction_type: refund.transactionType,
      status: refund.status,
      additional_information: refund.additionalInformation ?? null
    })
    .execute(connection, false);
}

/**
 * Formats an amount as the shop shows money, e.g. "€ 12,50" (the same
 * formatting as the Price GraphQL type).
 */
export function formatMoney(amount: number, currency: string, language: string): string {
  return new Intl.NumberFormat(language, { style: 'currency', currency }).format(amount);
}
