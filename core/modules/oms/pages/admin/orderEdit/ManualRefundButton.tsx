import { RefundButton } from '@components/admin/oms/orderEdit/payment/RefundButton';
import React from 'react';

interface ManualRefundButtonProps {
  order: {
    paymentMethod: string;
    paymentStatus: { code: string };
    refundApi: string;
    refundableAmount: { value: number };
    currency: string;
  };
}

// Refund on an admin order (payment method `manual`, ADR-0010), paid back
// outside the app (#272): it only records the refund. Cash on delivery gets
// no refund for now.
export default function ManualRefundButton({
  order: { paymentMethod, paymentStatus, refundApi, refundableAmount, currency }
}: ManualRefundButtonProps) {
  if (paymentMethod !== 'manual' || !['paid', 'partial_refunded'].includes(paymentStatus.code)) {
    return null;
  }
  return (
    <RefundButton
      formId="manualRefund"
      api={refundApi}
      refundable={{ value: refundableAmount.value, currency }}
      withNote
      intro="No money moves through the app: pay the customer back yourself, in cash or by bank transfer, and record it here."
      successMessage={(response) => `Refund of ${String(response.data?.amountText ?? '')} recorded`}
    />
  );
}

export const layout = {
  areaId: 'orderPaymentActions',
  sortOrder: 10
};

export const query = `
  query Query {
    order(uuid: getContextValue("orderId")) {
      paymentMethod
      paymentStatus {
        code
      }
      refundApi
      refundableAmount {
        value
      }
      currency
    }
  }
`;
