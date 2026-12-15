import type { AutomaticDiscountLine } from '@components/frontStore/checkout/checkout/summary/cart/Discount';
import { Discount } from '@components/frontStore/checkout/success/summary/order/Discount';
import { Shipping } from '@components/frontStore/checkout/success/summary/order/Shipping';
import { Subtotal } from '@components/frontStore/checkout/success/summary/order/Subtotal';
import { Tax } from '@components/frontStore/checkout/success/summary/order/Tax';
import { Total } from '@components/frontStore/checkout/success/summary/order/Total';
import React from 'react';

interface Money {
  text: string;
}

interface OrderSummaryProps {
  items: Array<{
    productName: string;
    qty: number;
    lineTotalInclTax: Money;
    lineTotal: Money;
  }>;
  subTotal?: Money;
  subTotalInclTax?: Money;
  shippingMethodName?: string;
  shippingFeeInclTax?: Money;
  totalTaxAmount?: Money;
  discountAmount?: Money;
  couponDiscountAmount?: Money;
  automaticDiscounts?: AutomaticDiscountLine[];
  coupon?: string;
  grandTotal?: Money;
  priceIncludingTax: boolean;
}

function OrderSummary({
  items,
  subTotal = { text: '0.00' },
  subTotalInclTax = { text: '0.00' },
  shippingMethodName = 'Free Shipping',
  shippingFeeInclTax = { text: '0.00' },
  totalTaxAmount = { text: '0.00' },
  discountAmount = { text: '0.00' },
  couponDiscountAmount,
  automaticDiscounts = [],
  coupon = '',
  grandTotal = { text: '0.00' },
  priceIncludingTax
}: OrderSummaryProps) {
  return (
    <div className="checkout-summary-block">
      <Subtotal count={items.length} total={priceIncludingTax ? subTotalInclTax.text : subTotal.text} />
      <Shipping method={shippingMethodName} cost={shippingFeeInclTax.text} />
      {!priceIncludingTax && <Tax amount={totalTaxAmount.text} />}
      <Discount
        code={coupon}
        discount={(couponDiscountAmount ?? discountAmount).text}
        automaticDiscounts={automaticDiscounts}
      />
      <Total total={grandTotal.text} priceIncludingTax={priceIncludingTax} totalTaxAmount={totalTaxAmount.text} />
    </div>
  );
}

export { OrderSummary };
