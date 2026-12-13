import { RefundButton } from '@components/admin/oms/orderEdit/payment/RefundButton';
import React from 'react';
import { MolliePaymentStatus } from '../../../types/molliePaymentStatus';

interface RefundOrder {
  paymentStatus: MolliePaymentStatus;
  orderId: string;
  paymentMethod: string;
  currency: string;
  refundableAmount: {
    value: number;
  };
}

interface MollieRefundButtonProps {
  refundAPI: string;
  order: RefundOrder;
}

// Mollie confirms a refund later, through its webhook: until then the refund
// is pending on the order (#272).
export default function MollieRefundButton({
  refundAPI,
  order: { paymentStatus, orderId, paymentMethod, currency, refundableAmount }
}: MollieRefundButtonProps) {
  if (paymentMethod !== 'mollie' || !['paid', 'partial_refunded'].includes(paymentStatus.code)) {
    return null;
  }
  return (
    <RefundButton
      formId="mollieRefund"
      api={refundAPI}
      orderId={orderId}
      refundable={{ value: refundableAmount.value, currency }}
      successMessage={() =>
        'Refund requested. The order status will update once Mollie confirms it.'
      }
    />
  );
}

export const layout = {
  areaId: 'orderPaymentActions',
  sortOrder: 10
};

export const query = `
  query Query {
    refundAPI: url(routeId: "mollieRefundPayment")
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
