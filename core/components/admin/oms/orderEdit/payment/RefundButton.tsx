import { Card } from '@components/admin/cms/Card';
import Button from '@components/form/Button';
import { Field } from '@components/form/Field';
import { Form } from '@components/form/Form';
import { useAlertContext } from '@components/modal/Alert';
import React from 'react';
import { toast } from 'react-toastify';

export interface RefundResponse {
  error?: { message: string };
  data?: Record<string, unknown>;
}

// The Refund button and dialog on the order's payment card (#272), for every
// payment method. The amount defaults to what is left to refund (paid minus
// earlier refunds), never more; the server checks it again.
export function RefundButton({
  formId,
  api,
  orderId,
  refundable,
  withNote = false,
  successMessage,
  intro
}: {
  formId: string;
  api: string;
  /** Sent as order_id when the API takes the order in the body */
  orderId?: string | number;
  refundable: { value: number; currency: string };
  withNote?: boolean;
  /** Shown after a refund was accepted; the page reloads after it */
  successMessage: (response: RefundResponse) => string;
  intro?: React.ReactNode;
}) {
  const { openAlert, closeAlert, dispatchAlert } = useAlertContext();
  const stopLoading = () =>
    dispatchAlert({ type: 'update', payload: { secondaryAction: { isLoading: false } } });

  if (!(refundable.value > 0)) {
    return null;
  }

  return (
    <Card.Session>
      <div className="flex justify-end">
        <Button
          title="Refund"
          variant="secondary"
          onAction={() => {
            openAlert({
              heading: 'Refund',
              content: (
                <div>
                  {intro && <div className="mb-4">{intro}</div>}
                  <Form
                    id={formId}
                    method="POST"
                    action={api}
                    submitBtn={false}
                    isJSON
                    onSuccess={(response: unknown) => {
                      const result = response as RefundResponse;
                      if (result.error) {
                        toast.error(result.error.message);
                        stopLoading();
                      } else {
                        closeAlert();
                        // Reload once the message was read: the summary
                        // shows the new refund line
                        toast.success(successMessage(result), {
                          autoClose: 3000,
                          onClose: () => window.location.reload()
                        });
                      }
                    }}
                    onValidationError={stopLoading}
                  >
                    <Field
                      type="text"
                      name="amount"
                      label="Refund amount"
                      placeholder="Refund amount"
                      value={refundable.value.toFixed(2)}
                      validationRules={['notEmpty']}
                      suffix={refundable.currency}
                      instruction={`At most ${refundable.value.toFixed(2)} ${refundable.currency}`}
                    />
                    {withNote && (
                      <Field
                        type="textarea"
                        name="note"
                        label="Note (optional)"
                        placeholder="For example: paid back by bank transfer"
                        value=""
                      />
                    )}
                    {orderId !== undefined && (
                      <input type="hidden" name="order_id" value={orderId} />
                    )}
                  </Form>
                </div>
              ),
              primaryAction: {
                title: 'Cancel',
                onAction: closeAlert,
                variant: ''
              },
              secondaryAction: {
                title: 'Refund',
                onAction: () => {
                  dispatchAlert({
                    type: 'update',
                    payload: { secondaryAction: { isLoading: true } }
                  });
                  document
                    .getElementById(formId)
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
  );
}
