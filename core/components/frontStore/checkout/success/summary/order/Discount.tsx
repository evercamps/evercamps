import type { AutomaticDiscountLine } from '@components/frontStore/checkout/checkout/summary/cart/Discount';
import React from 'react';
import { _ } from '../../../../../../lib/locale/translate/_.js';

interface DiscountProps {
  /** The coupon's own part of the discount */
  discount?: string;
  code?: string | null;
  automaticDiscounts?: AutomaticDiscountLine[];
}

// Each automatic discount on its own row (ADR-0016), then the coupon with
// only its own part of the discount.
export function Discount({ discount, code, automaticDiscounts = [] }: DiscountProps) {
  return (
    <>
      {automaticDiscounts.map((automatic) => (
        <div key={automatic.uuid} className="summary-row">
          <span>{automatic.name}</span>
          <div>
            <div>-{automatic.amount.text}</div>
          </div>
        </div>
      ))}
      {code && discount && (
        <div className="summary-row">
          <span>{_('Discount')}</span>
          <div>
            <div>{code}</div>
            <div>{discount}</div>
          </div>
        </div>
      )}
    </>
  );
}
