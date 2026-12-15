import React from 'react';

interface AutomaticDiscountLine {
  uuid: string;
  name: string;
  amount: { text: string };
}

interface DiscountProps {
  /** The coupon's own part of the discount */
  discount?: string;
  code?: string | null;
  automaticDiscounts?: AutomaticDiscountLine[];
}

// Each automatic discount on its own row (ADR-0016), with the name and amount
// the order kept, then the coupon with only its own part of the discount.
export function Discount({ discount = '', code, automaticDiscounts = [] }: DiscountProps) {
  return (
    <>
      {automaticDiscounts.map((automatic) => (
        <div key={automatic.uuid} className="summary-row">
          <span>{automatic.name}</span>
          <div>
            <div>Automatic discount</div>
            <div>-{automatic.amount.text}</div>
          </div>
        </div>
      ))}
      {(code || automaticDiscounts.length === 0) && (
        <div className="summary-row">
          <span>Discount</span>
          <div>
            <div>{code}</div>
            <div>{discount}</div>
          </div>
        </div>
      )}
    </>
  );
}
