import Area from '@components/Area';
import Button from '@components/form/Button';
import { Tax } from '@components/frontStore/checkout/checkout/summary/cart/Tax';
import { Total } from '@components/frontStore/checkout/checkout/summary/cart/Total';
import React from 'react';
import { _ } from '../../../../../lib/locale/translate/_.js';

interface Money {
  value?: number;
  text: string;
}

function Subtotal({ subTotal = { value: 0, text: '' } }: { subTotal?: Money }) {
  return (
    <div className="flex justify-between gap-12">
      <div>{_('Sub total')}</div>
      <div className="text-right">{subTotal.text}</div>
    </div>
  );
}

// Each automatic discount on its own line (ADR-0016), then the coupon with
// only its own part of the discount.
interface DiscountProps {
  couponDiscountAmount?: Money;
  coupon?: string | null;
  automaticDiscounts?: Array<{ uuid: string; name: string; amount: Money }>;
}

function Discount({ couponDiscountAmount = { value: 0, text: '' }, coupon = '', automaticDiscounts = [] }: DiscountProps) {
  return (
    <>
      {automaticDiscounts.map((discount) => (
        <div key={discount.uuid} className="flex justify-between gap-12">
          <div>{discount.name}</div>
          <div className="text-right">-{discount.amount.text}</div>
        </div>
      ))}
      {coupon && (
        <div className="flex justify-between gap-12">
          <div>{_('Discount(${coupon})', { coupon })}</div>
          <div className="text-right">{couponDiscountAmount.text}</div>
        </div>
      )}
    </>
  );
}

interface SummaryProps {
  checkoutUrl: string;
  cart: {
    totalQty?: number;
    subTotal: Money;
    subTotalInclTax: Money;
    totalTaxAmount: Money;
    grandTotal: Money;
    coupon?: string | null;
    couponDiscountAmount?: Money;
    automaticDiscounts?: DiscountProps['automaticDiscounts'];
  };
  setting: { priceIncludingTax: boolean };
}

function Summary({
  checkoutUrl,
  cart: {
    totalQty,
    subTotal,
    subTotalInclTax,
    totalTaxAmount,
    grandTotal,
    coupon,
    couponDiscountAmount,
    automaticDiscounts
  },
  setting: { priceIncludingTax }
}: SummaryProps) {
  if (totalQty === undefined || totalQty <= 0) {
    return null;
  }
  return (
    <div className="summary">
      <div className="grid grid-cols-1 gap-8">
        <h4>{_('Order summary')}</h4>
        <Area
          id="shoppingCartSummary"
          noOuter
          coreComponents={[
            {
              component: { default: Subtotal },
              props: {
                subTotal: priceIncludingTax ? subTotalInclTax : subTotal
              },
              sortOrder: 10,
              id: 'shoppingCartSubtotal'
            },
            {
              component: { default: Discount },
              props: { couponDiscountAmount, coupon, automaticDiscounts },
              sortOrder: 20,
              id: 'shoppingCartDiscount'
            },
            {
              component: {
                default: priceIncludingTax ? () => null : Tax
              },
              props: {
                amount: totalTaxAmount.text
              },
              sortOrder: 30,
              id: 'tax'
            },
            {
              component: {
                default: Total
              },
              props: {
                total: grandTotal.text,
                totalTaxAmount: totalTaxAmount.text,
                priceIncludingTax
              },
              sortOrder: 30,
              id: 'tax'
            }
          ]}
        />
      </div>
      <div className="shopping-cart-checkout-btn flex justify-between mt-8">
        <Button url={checkoutUrl} title={_('CHECKOUT')} variant="primary" />
      </div>
    </div>
  );
}

export default Summary;

export const layout = {
  areaId: 'shoppingCartRight',
  sortOrder: 10
};

export const query = `
  query Query {
    cart(id: getContextValue('cartId', null)) {
      totalQty
      subTotal {
        value
        text
      }
      subTotalInclTax {
        value
        text
      }
      grandTotal {
        value
        text
      }
      
      totalTaxAmount {
        value
        text
      }
      discountAmount {
        value
        text
      }
      couponDiscountAmount {
        value
        text
      }
      automaticDiscounts {
        uuid
        name
        amount {
          value
          text
        }
      }
      coupon
    }
    setting {
      priceIncludingTax
    }
    checkoutUrl: url(routeId: "checkout")
  }
`;
