import Area from '@components/Area';
import { CartSummary } from '@components/frontStore/checkout/checkout/summary/Cart';
import { Items } from '@components/frontStore/checkout/checkout/summary/Items';
import React from 'react';
import './SummaryMobile.scss';

interface Money {
  value?: number;
  text: string;
}

interface SummaryProps {
  cart: {
    items: Array<Record<string, any>>;
    shippingFeeInclTax: Money;
    [key: string]: any;
  };
  setting: { priceIncludingTax: boolean };
}

export default function Summary({ cart, setting: { priceIncludingTax } }: SummaryProps) {
  return (
    <Area
      id="checkoutSummary"
      className="checkout-summary checkout__summary__mobile md:hidden divide-y border rounded border-divider px-8 mb-8"
      coreComponents={[
        {
          component: { default: Items },
          props: { items: cart.items, priceIncludingTax },
          sortOrder: 20,
          id: 'checkoutOrderSummaryItems'
        },
        {
          component: { default: CartSummary },
          props: { ...cart, priceIncludingTax },
          sortOrder: 30,
          id: 'checkoutOrderSummaryCart'
        }
      ]}
    />
  );
}

export const layout = {
  areaId: 'beforePlaceOrderButton',
  sortOrder: 10
};

export const query = `
  query Query {
    cart {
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
      discountAmount {
        value
        text
      }
      totalTaxAmount {
        value
        text
      }
      shippingFeeInclTax {
        value
        text
      }
      shippingMethodName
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
      items {
        thumbnail
        productName
        productSku
        qty
        memberPriceApplied
        regularPrice {
          value
          text
        }
        regularPriceInclTax {
          value
          text
        }
        lineTotalInclTax {
          value
          text
        }
        lineTotal {
          value
          text
        }
      }
    }
    setting {
      priceIncludingTax
    }
  }
`;
