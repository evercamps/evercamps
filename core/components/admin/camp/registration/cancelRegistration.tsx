import { Select } from '@components/form/fields/Select';
import { TextArea } from '@components/form/fields/Textarea';
import { useAlertContext } from '@components/modal/Alert';
import React from 'react';
import { toast } from 'react-toastify';

// Cancelling one registration from the admin (GLOSSARY "Cancelled
// registration", ADR-0015), shared by the participant page and the order
// page. It always goes through the preview first, because what happens
// depends on the order:
// - an open order (not paid yet) is edited: the line is taken off;
// - on a paid order only the registration is cancelled, with a reason;
// - any other unpaid order is cancelled as a whole on the order page.

export type TakeOffMode = 'take_off' | 'cancel' | 'order_not_paid' | 'delete';

export interface TakeOffPlan {
  mode: TakeOffMode;
  order: { orderNumber: string; uuid?: string; editUrl?: string } | null;
  registration: string | null;
  lastActive: boolean;
  reasons: { value: string; label: string }[];
}

interface Choice {
  reason: string;
  note: string;
}

async function json(response: Response): Promise<any> {
  try {
    return await response.json();
  } catch {
    return { error: { message: 'Something went wrong' } };
  }
}

export async function fetchTakeOffPlan(previewApi: string): Promise<TakeOffPlan> {
  const body = await json(await fetch(previewApi, { credentials: 'same-origin' }));
  if (body.error) {
    throw new Error(body.error.message);
  }
  return body.data as TakeOffPlan;
}

/** Cancels one registration, with the reason when its order is paid */
export async function cancelRegistration(
  api: string,
  choice?: Choice
): Promise<{ ok: boolean; error?: string }> {
  const body = await json(
    await fetch(api, {
      method: 'DELETE',
      headers: { 'Content-Type': 'application/json' },
      credentials: 'same-origin',
      body: JSON.stringify(choice ?? {})
    })
  );
  if (body.error) {
    return { ok: false, error: body.error.message };
  }
  return { ok: true };
}

function OrderLink({ order }: { order: NonNullable<TakeOffPlan['order']> }) {
  return order.editUrl ? (
    <a href={order.editUrl} className="text-interactive hover:underline">
      order #{order.orderNumber}
    </a>
  ) : (
    <>order #{order.orderNumber}</>
  );
}

/**
 * Reports the reason and note through callbacks. The admin dialog keeps its
 * content in frozen (immer) state, so an object passed in as a prop to write
 * the choice into would be frozen too.
 */
interface ChoiceCallbacks {
  onReason: (reason: string) => void;
  onNote: (note: string) => void;
}

/** The reason (required) and an optional note, for a paid order */
function ReasonFields({
  reasons,
  onReason,
  onNote
}: { reasons: TakeOffPlan['reasons'] } & ChoiceCallbacks) {
  const [reason, setReason] = React.useState('');
  return (
    <div className="flex flex-col gap-4">
      <Select
        name="cancelReason"
        label="Why is it cancelled?"
        placeholder="Choose a reason"
        value={reason}
        options={reasons.map((r) => ({ value: r.value, text: r.label }))}
        onChange={(e) => {
          setReason(e.target.value);
          onReason(e.target.value);
        }}
      />
      <TextArea
        name="cancelNote"
        label="Note (optional)"
        instruction={undefined}
        placeholder={undefined}
        error={undefined}
        value=""
        onChange={(value: string) => onNote(value)}
      />
    </div>
  );
}

/** What cancelling does, shown in the confirmation */
export function TakeOffSummary({
  plan,
  onReason,
  onNote
}: { plan: TakeOffPlan } & ChoiceCallbacks) {
  const { order } = plan;
  if (plan.mode === 'delete') {
    return (
      <p>
        This registration has no order (it is from before orders were created in the admin). It
        is deleted.
      </p>
    );
  }
  if (plan.mode === 'order_not_paid') {
    return (
      <div className="flex flex-col gap-4">
        {plan.registration && <p className="font-semibold">{plan.registration}</p>}
        <p>
          {order ? <OrderLink order={order} /> : 'Its order'} is not paid yet, so this
          registration can&apos;t be cancelled on its own. Cancel the order instead: that cancels
          all its registrations and gives their seats back.
        </p>
      </div>
    );
  }
  return (
    <div className="flex flex-col gap-4">
      {plan.registration && <p className="font-semibold">{plan.registration}</p>}
      {plan.mode === 'take_off' && order && (
        <>
          <p>
            It is taken off open <OrderLink order={order} />: the order total is lowered and its
            seat given back.
          </p>
          {plan.lastActive && (
            <p>
              It is the last registration on this order. You may want to cancel{' '}
              <OrderLink order={order} /> instead.
            </p>
          )}
        </>
      )}
      {plan.mode === 'cancel' && order && (
        <>
          <p>Its seat is given back. The registration is kept, marked as cancelled.</p>
          <div className="border-2 border-warning rounded p-4">
            This registration belongs to paid <OrderLink order={order} />. Cancelling it does not
            change the order or refund anything: handle a refund on the order page.
          </div>
          <ReasonFields reasons={plan.reasons} onReason={onReason} onNote={onNote} />
        </>
      )}
    </div>
  );
}

const HEADINGS: Record<TakeOffMode, string> = {
  take_off: 'Take registration off the order?',
  cancel: 'Cancel registration?',
  order_not_paid: 'Order not paid yet',
  delete: 'Delete registration?'
};

const CONFIRM: Record<TakeOffMode, string> = {
  take_off: 'Take it off',
  cancel: 'Cancel registration',
  order_not_paid: '',
  delete: 'Delete registration'
};

/**
 * Returns `cancel(previewApi, api)`: previews, asks for confirmation (and a
 * reason) in the admin dialog, cancels and calls `onDone`.
 */
export function useCancelRegistration(onDone: () => void) {
  const { openAlert, closeAlert, dispatchAlert } = useAlertContext();

  return async (previewApi: string, api: string) => {
    let plan: TakeOffPlan;
    try {
      plan = await fetchTakeOffPlan(previewApi);
    } catch (e: any) {
      toast.error(e.message);
      return;
    }
    // Kept here, outside the dialog's frozen state (see ChoiceCallbacks)
    const choice: Choice = { reason: '', note: '' };
    openAlert({
      heading: HEADINGS[plan.mode],
      content: (
        <TakeOffSummary
          plan={plan}
          onReason={(reason) => {
            choice.reason = reason;
          }}
          onNote={(note) => {
            choice.note = note;
          }}
        />
      ),
      primaryAction: {
        title: plan.mode === 'order_not_paid' ? 'Close' : 'Keep it',
        onAction: closeAlert,
        variant: 'primary'
      },
      secondaryAction:
        plan.mode === 'order_not_paid'
          ? undefined
          : {
              title: CONFIRM[plan.mode],
              variant: 'critical',
              isLoading: false,
              onAction: async () => {
                if (plan.mode === 'cancel' && !choice.reason) {
                  toast.error('Choose why the registration is cancelled');
                  return;
                }
                dispatchAlert({ type: 'update', payload: { secondaryAction: { isLoading: true } } });
                const outcome = await cancelRegistration(
                  api,
                  plan.mode === 'cancel' ? choice : undefined
                );
                closeAlert();
                if (!outcome.ok) {
                  toast.error(outcome.error);
                  return;
                }
                onDone();
              }
            }
    });
  };
}
