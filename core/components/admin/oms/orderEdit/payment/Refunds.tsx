import React from 'react';

export interface OrderRefund {
  amount: { text: string };
  status: string;
  note?: string | null;
}

// The refund lines under the order total (#272): a negative "Refunded" line
// per refund, then "Net paid". A refund still waiting for the payment
// provider (Mollie) is greyed and doesn't count in Net paid yet. A failed
// refund isn't shown: it paid nothing back (it is in the order's activity).
export function Refunds({
  refunds,
  netPaid
}: {
  refunds: OrderRefund[];
  netPaid?: { text: string } | null;
}) {
  const shown = refunds.filter((refund) => refund.status !== 'failed');
  if (shown.length === 0) {
    return null;
  }
  return (
    <>
      {shown.map((refund, index) => {
        const pending = refund.status === 'pending';
        return (
          <div key={index} className={`summary-row ${pending ? 'text-textSubdued' : ''}`}>
            <span>{pending ? 'Refunded (pending)' : 'Refunded'}</span>
            <div>
              <div>{refund.note ?? ''}</div>
              <div>-{refund.amount.text}</div>
            </div>
          </div>
        );
      })}
      {netPaid && (
        <div className="summary-row font-semibold">
          <span>Net paid</span>
          <div>
            <span />
            <div>{netPaid.text}</div>
          </div>
        </div>
      )}
    </>
  );
}
