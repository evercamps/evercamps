import { describe, expect, it } from '@jest/globals';
import { isPaidOrder, parseAmount, refundPaymentStatus } from '../../services/refunds.js';

// Refunds (ADR-0013): the amount the organiser types, and the payment status
// a paid order gets from what was refunded.

describe('parseAmount', () => {
  it('reads a decimal point or comma with at most two decimals', () => {
    expect(parseAmount('160')).toBe(160);
    expect(parseAmount('160,5')).toBe(160.5);
    expect(parseAmount(' 20.01 ')).toBe(20.01);
    expect(parseAmount(12.345)).toBe(12.35);
  });

  it('refuses anything else', () => {
    expect(parseAmount('1.234')).toBeNull();
    expect(parseAmount('-5')).toBeNull();
    expect(parseAmount('1.000,00')).toBeNull();
    expect(parseAmount('')).toBeNull();
    expect(parseAmount(undefined)).toBeNull();
  });
});

describe('refundPaymentStatus', () => {
  it('stays paid without refunds', () => {
    expect(refundPaymentStatus(180, 0)).toBe('paid');
  });

  it('is partially refunded while something is kept, such as a fee', () => {
    expect(refundPaymentStatus(180, 160)).toBe('partial_refunded');
  });

  it('is refunded once everything went back', () => {
    expect(refundPaymentStatus(180, 180)).toBe('refunded');
    expect(refundPaymentStatus(0.3, 0.1 + 0.2)).toBe('refunded');
  });
});

describe('isPaidOrder', () => {
  it('counts paid and (partially) refunded orders as paid', () => {
    expect(isPaidOrder({ payment_status: 'paid' })).toBe(true);
    expect(isPaidOrder({ payment_status: 'partial_refunded' })).toBe(true);
    expect(isPaidOrder({ payment_status: 'refunded' })).toBe(true);
    expect(isPaidOrder({ payment_status: 'pending' })).toBe(false);
    expect(isPaidOrder({ payment_status: 'canceled' })).toBe(false);
  });
});
