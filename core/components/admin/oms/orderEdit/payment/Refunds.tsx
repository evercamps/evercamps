import React from 'react';

// Under the order total once something was refunded (ADR-0013): what went
// back to the customer and what the organiser kept (GLOSSARY: Net paid).
export function Refunded({ amount }: { amount: string }) {
  return (
    <div className="summary-row">
      <span>Refunded</span>
      <div>
        <span />
        <div>-{amount}</div>
      </div>
    </div>
  );
}

export function NetPaid({ amount }: { amount: string }) {
  return (
    <div className="summary-row">
      <span className="font-semibold">Net paid</span>
      <div>
        <span />
        <div className="font-semibold">{amount}</div>
      </div>
    </div>
  );
}
