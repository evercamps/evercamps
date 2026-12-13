import { describe, expect, it } from '@jest/globals';
import {
  assertRefundable,
  parseRefundAmount,
  paymentStatusAfterRefunds,
  RefundError,
  summarizeRefunds
} from '../../services/refunds.js';

// Refunds (#272): what is left to refund, Net paid, and the payment status
// that follows from confirmed refunds.

const paidOrder = { grand_total: '230.0000', payment_status: 'paid' };

describe('parseRefundAmount', () => {
  it('reads a decimal point or comma', () => {
    expect(parseRefundAmount('12.50')).toBe(12.5);
    expect(parseRefundAmount('12,5')).toBe(12.5);
    expect(parseRefundAmount(' 230 ')).toBe(230);
    expect(parseRefundAmount(40)).toBe(40);
  });

  it('refuses zero, negatives, more than 2 decimals and text', () => {
    expect(parseRefundAmount('0')).toBeNull();
    expect(parseRefundAmount('-5')).toBeNull();
    expect(parseRefundAmount('1.005')).toBeNull();
    expect(parseRefundAmount('abc')).toBeNull();
    expect(parseRefundAmount(undefined)).toBeNull();
  });
});

describe('summarizeRefunds', () => {
  it('leaves the whole total to refund when nothing was refunded', () => {
    const summary = summarizeRefunds(paidOrder, []);
    expect(summary).toMatchObject({ paid: 230, refunded: 0, pending: 0, remaining: 230, netPaid: 230 });
  });

  it('takes confirmed and pending refunds off what is left, but only confirmed ones off Net paid', () => {
    const summary = summarizeRefunds(paidOrder, [
      { amount: '30.1000', status: 'confirmed' },
      { amount: '50', status: 'pending' },
      { amount: '100', status: 'failed' }
    ]);
    expect(summary.refunded).toBe(30.1);
    expect(summary.pending).toBe(50);
    expect(summary.remaining).toBe(149.9);
    expect(summary.netPaid).toBe(199.9);
  });

  it('has nothing to refund on an unpaid order', () => {
    expect(summarizeRefunds({ grand_total: 230, payment_status: 'pending' }, []).remaining).toBe(0);
  });

  it('reads the note of an offline refund', () => {
    const [refund] = summarizeRefunds(paidOrder, [
      { amount: 10, status: 'confirmed', additional_information: JSON.stringify({ note: 'bank' }) }
    ]).refunds;
    expect(refund.note).toBe('bank');
  });

  it('has no note for a provider refund', () => {
    const [refund] = summarizeRefunds(paidOrder, [
      { amount: 10, status: 'confirmed', additional_information: JSON.stringify({ id: 're_1' }) }
    ]).refunds;
    expect(refund.note).toBeNull();
  });
});

describe('paymentStatusAfterRefunds', () => {
  it('is partial_refunded for part of the total, refunded for all of it', () => {
    expect(paymentStatusAfterRefunds(summarizeRefunds(paidOrder, []))).toBe('paid');
    expect(
      paymentStatusAfterRefunds(summarizeRefunds(paidOrder, [{ amount: 30, status: 'confirmed' }]))
    ).toBe('partial_refunded');
    expect(
      paymentStatusAfterRefunds(
        summarizeRefunds(paidOrder, [
          { amount: 200, status: 'confirmed' },
          { amount: 30, status: 'confirmed' }
        ])
      )
    ).toBe('refunded');
  });

  it('ignores pending refunds', () => {
    expect(
      paymentStatusAfterRefunds(summarizeRefunds(paidOrder, [{ amount: 230, status: 'pending' }]))
    ).toBe('paid');
  });
});

describe('assertRefundable', () => {
  const summary = summarizeRefunds(paidOrder, [{ amount: 30, status: 'confirmed' }]);

  it('allows up to what is left', () => {
    expect(() => assertRefundable(paidOrder, summary, 200)).not.toThrow();
  });

  it('refuses more than what is left', () => {
    expect(() => assertRefundable(paidOrder, summary, 200.01)).toThrow(RefundError);
  });

  it('refuses an order that is not paid', () => {
    expect(() =>
      assertRefundable({ payment_status: 'pending' }, summarizeRefunds({ ...paidOrder, payment_status: 'pending' }, []), 10)
    ).toThrow('Only a paid order can be refunded');
  });

  it('refuses a missing amount', () => {
    expect(() => assertRefundable(paidOrder, summary, null)).toThrow(RefundError);
  });

  it('says so when a pending refund takes what is left', () => {
    const pending = summarizeRefunds(paidOrder, [{ amount: 230, status: 'pending' }]);
    expect(() => assertRefundable(paidOrder, pending, 1)).toThrow('waiting for confirmation');
  });
});
