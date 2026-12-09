import { Card } from '@components/admin/cms/Card';
import Button from '@components/form/Button';
import { Field } from '@components/form/Field';
import { Form } from '@components/form/Form';
import { useAlertContext } from '@components/modal/Alert';
import RenderIfTrue from '@components/RenderIfTrue';
import React from 'react';
import { toast } from 'react-toastify';

interface RecordRefundOrder {
  paymentStatus: { code: string };
  paymentMethod: string;
  offlineRefundApi: string;
  netPaid: { value: number; currency: string };
}

interface RecordRefundButtonProps {
  order: RecordRefundOrder;
}

// An order paid offline (cash on delivery, or an admin order paid offline) is
// refunded by the organiser themselves; this records it (ADR-0013).
export default function RecordRefundButton({
  order: { paymentStatus, paymentMethod, offlineRefundApi, netPaid }
}: RecordRefundButtonProps) {
  const { openAlert, closeAlert, dispatchAlert } = useAlertContext();
  const stopLoading = () =>
    dispatchAlert({
      type: 'update',
      payload: { secondaryAction: { isLoading: false } }
    });

  return (
    <RenderIfTrue
      condition={
        ['cod', 'manual'].includes(paymentMethod) &&
        ['paid', 'partial_refunded'].includes(paymentStatus.code) &&
        netPaid.value > 0
      }
    >
      <Card.Session>
        <div className="flex justify-end">
          <Button
            title="Record refund"
            variant="secondary"
            onAction={() => {
              openAlert({
                heading: 'Record refund',
                content: (
                  <div>
                    <p className="mb-4">
                      Record money you paid back to the customer yourself, for example by bank
                      transfer. Registrations are not cancelled by a refund.
                    </p>
                    <Form
                      id="offlineRefund"
                      method="POST"
                      action={offlineRefundApi}
                      submitBtn={false}
                      isJSON
                      onSuccess={(responseJson: unknown) => {
                        const result = responseJson as { error?: { message: string } };
                        if (result.error) {
                          toast.error(result.error.message);
                          stopLoading();
                        } else {
                          window.location.reload();
                        }
                      }}
                      onValidationError={stopLoading}
                    >
                      <Field
                        type="text"
                        name="amount"
                        label="Refund amount"
                        placeholder="Refund amount"
                        inputMode="decimal"
                        value={netPaid.value.toFixed(2)}
                        validationRules={['notEmpty']}
                        suffix={netPaid.currency}
                      />
                      <Field
                        type="text"
                        name="note"
                        label="Note"
                        placeholder="For example: bank transfer, administrative fee kept"
                        value=""
                      />
                    </Form>
                  </div>
                ),
                primaryAction: {
                  title: 'Cancel',
                  onAction: closeAlert,
                  variant: ''
                },
                secondaryAction: {
                  title: 'Record refund',
                  onAction: () => {
                    dispatchAlert({
                      type: 'update',
                      payload: { secondaryAction: { isLoading: true } }
                    });
                    document
                      .getElementById('offlineRefund')
                      ?.dispatchEvent(new Event('submit', { cancelable: true, bubbles: true }));
                  },
                  variant: 'primary',
                  isLoading: false
                }
              });
            }}
          />
        </div>
      </Card.Session>
    </RenderIfTrue>
  );
}

export const layout = {
  areaId: 'orderPaymentActions',
  sortOrder: 15
};

export const query = `
  query Query {
    order(uuid: getContextValue("orderId")) {
      paymentStatus {
        code
      }
      paymentMethod
      offlineRefundApi
      netPaid {
        value
        currency
      }
    }
  }
`;
