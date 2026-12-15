import Area from '@components/Area';
import { Items } from '@components/frontStore/checkout/success/summary/items/Items';
import { OrderSummary } from '@components/frontStore/checkout/success/summary/order/OrderSummary';
import React from 'react';
import './Summary.scss';

interface SummaryProps {
  order: {
    items: Array<{
      productName: string;
      qty: number;
      thumbnail?: string;
      lineTotalInclTax: { text: string };
      lineTotal: { text: string };
    }>;
    [key: string]: any;
  };
  setting: { priceIncludingTax: boolean };
}

export default function Summary({ order, setting: { priceIncludingTax } }: SummaryProps) {
  return (
    <Area
      id="checkoutSuccessSummary"
      className="checkout-summary h-full hidden md:block"
      coreComponents={[
        {
          component: { default: Items },
          props: { items: order.items, priceIncludingTax },
          sortOrder: 20,
          id: 'checkoutSuccessOrderSummaryItems'
        },
        {
          component: { default: OrderSummary },
          props: { ...order, priceIncludingTax },
          sortOrder: 30,
          id: 'checkoutSuccessOrderSummary'
        }
      ]}
    />
  );
}

export const layout = {
  areaId: 'checkoutSuccessPageRight',
  sortOrder: 10
};

export const query = `
  query Query {
    order (uuid: getContextValue('orderId')) {
      orderNumber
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
      shippingMethodName
      shippingFeeInclTax {
        value
        text
      }
      totalTaxAmount {
        value
        text
      }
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
      items {
        productName
        thumbnail
        productSku
        qty
        variantLabel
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
