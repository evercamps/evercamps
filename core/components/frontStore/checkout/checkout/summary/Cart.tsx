import { Shipping } from '@components/frontStore/checkout/checkout/summary//cart/Shipping';
import { Subtotal } from '@components/frontStore/checkout/checkout/summary//cart/Subtotal';
import { Tax } from '@components/frontStore/checkout/checkout/summary//cart/Tax';
import { Total } from '@components/frontStore/checkout/checkout/summary//cart/Total';
import { type AutomaticDiscountLine, Discount } from '@components/frontStore/checkout/checkout/summary/cart/Discount';
import React from 'react';

interface Money {
  text: string;
}

interface CartSummaryProps {
  totalQty?: number | string;
  subTotal?: Money;
  subTotalInclTax?: Money;
  grandTotal?: Money;
  discountAmount?: Money;
  couponDiscountAmount?: Money;
  automaticDiscounts?: AutomaticDiscountLine[];
  totalTaxAmount?: Money;
  shippingMethodName?: string;
  shippingFeeInclTax: Money;
  coupon?: string;
  priceIncludingTax?: boolean;
}

function CartSummary({
  totalQty = '',
  subTotal = { text: '' },
  subTotalInclTax = { text: '' },
  grandTotal = { text: '' },
  discountAmount = { text: '' },
  couponDiscountAmount,
  automaticDiscounts = [],
  totalTaxAmount = { text: '' },
  shippingMethodName = '',
  shippingFeeInclTax,
  coupon = '',
  priceIncludingTax = false
}: CartSummaryProps) {
  return (
    <div className="checkout-summary-block">
      <Subtotal count={totalQty} total={priceIncludingTax ? subTotalInclTax.text : subTotal.text} />
      <Shipping method={shippingMethodName} cost={shippingFeeInclTax.text} />
      {!priceIncludingTax && <Tax amount={totalTaxAmount.text} />}
      <Discount
        code={coupon}
        discount={(couponDiscountAmount ?? discountAmount).text}
        automaticDiscounts={automaticDiscounts}
      />
      <Total totalTaxAmount={totalTaxAmount.text} total={grandTotal.text} priceIncludingTax={priceIncludingTax} />
    </div>
  );
}

export { CartSummary };
