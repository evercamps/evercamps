import { describe, expect, it } from '@jest/globals';
import { refundStatusFromMollie } from '../../services/syncRefunds.js';

// A Mollie refund is pending until Mollie reports it refunded (#272).
describe('refundStatusFromMollie', () => {
  it('confirms a refunded refund', () => {
    expect(refundStatusFromMollie('refunded')).toBe('confirmed');
  });

  it('fails a failed or canceled refund', () => {
    expect(refundStatusFromMollie('failed')).toBe('failed');
    expect(refundStatusFromMollie('canceled')).toBe('failed');
  });

  it('keeps queued, pending and processing refunds pending', () => {
    expect(refundStatusFromMollie('queued')).toBe('pending');
    expect(refundStatusFromMollie('pending')).toBe('pending');
    expect(refundStatusFromMollie('processing')).toBe('pending');
  });
});
