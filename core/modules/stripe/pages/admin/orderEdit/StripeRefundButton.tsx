import { RefundButton } from '@components/admin/oms/orderEdit/payment/RefundButton';
import React from 'react';

interface StripeRefundButtonProps {
  refundAPI: string;
  order: {
    paymentStatus: {
      code: string;
    };
    orderId: string;
    paymentMethod: string;
    currency: string;
    refundableAmount: {
      value: number;
    };
  };
}

// Stripe refunds straight away: the payment status and the summary update at
// once (#272).
export default function StripeRefundButton({
  refundAPI,
  order: { paymentStatus, orderId, paymentMethod, currency, refundableAmount }
}: StripeRefundButtonProps) {
  if (paymentMethod !== 'stripe' || !['paid', 'partial_refunded'].includes(paymentStatus.code)) {
    return null;
  }
  return (
    <RefundButton
      formId="stripeRefund"
      api={refundAPI}
      orderId={orderId}
      refundable={{ value: refundableAmount.value, currency }}
      successMessage={(response) => `Refund of ${String(response.data?.amountText ?? '')} completed`}
    />
  );
}

export const layout = {
  areaId: 'orderPaymentActions',
  sortOrder: 10
};

export const query = `
  query Query {
    refundAPI: url(routeId: "refundPaymentIntent")
    order(uuid: getContextValue("orderId")) {
      orderId
      currency
      refundableAmount {
        value
      }
      paymentStatus {
        code
      }
      paymentMethod
    }
  }
`;
