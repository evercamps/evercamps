import React from 'react';

// Cancelling a registration from the admin (ADR-0010, GLOSSARY "Cancelled
// registration"), shared by the participant page and the registration grid.
// It always goes through the take-off preview first, so the confirmation
// names every registration that is cancelled with it.

export type TakeOffMode =
  | 'take_off'
  | 'cancel_registration'
  | 'cancel_order'
  | 'order_not_cancellable'
  | 'delete';

export interface TakeOffPlan {
  mode: TakeOffMode;
  order: { orderNumber: string; uuid?: string; editUrl?: string } | null;
  cancelledRegistrations: string[];
}

/** An order that can't be cancelled from here, to show with a link to it */
export interface NotCancellableOrder {
  orderNumber: string;
  editUrl?: string;
}

export function confirmationText(plans: TakeOffPlan[]): string {
  const lines: string[] = [];
  for (const plan of plans) {
    if (plan.mode === 'delete') {
      lines.push('A registration without an order (from before orders were created in the admin) is deleted.');
    } else if (plan.mode === 'take_off') {
      lines.push(
        `Cancel on open order #${plan.order?.orderNumber} (its seat is released and the order total is lowered):\n  ${plan.cancelledRegistrations.join('\n  ')}`
      );
    } else if (plan.mode === 'cancel_registration') {
      // A paid order (ADR-0013): the order and what was paid stay
      lines.push(
        `Cancel on paid order #${plan.order?.orderNumber} (its seat is released; the order total stays what was paid and nothing is refunded; refund separately on the order page):\n  ${plan.cancelledRegistrations.join('\n  ')}`
      );
    } else if (plan.mode === 'cancel_order') {
      lines.push(
        `Cancel the whole order #${plan.order?.orderNumber}, with every registration on it:\n  ${plan.cancelledRegistrations.join('\n  ')}`
      );
    }
  }
  return `${lines.join('\n\n')}\n\nContinue?`;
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

/** Cancels one registration; a paid order comes back as notCancellable */
export async function cancelRegistration(api: string): Promise<{
  ok: boolean;
  error?: string;
  notCancellable?: NotCancellableOrder;
}> {
  const body = await json(
    await fetch(api, {
      method: 'DELETE',
      headers: { 'Content-Type': 'application/json' },
      credentials: 'same-origin'
    })
  );
  if (body.error) {
    if (body.error.code === 'ORDER_NOT_CANCELLABLE' && body.error.details?.order) {
      return { ok: false, notCancellable: body.error.details.order };
    }
    return { ok: false, error: body.error.message };
  }
  return { ok: true };
}

/**
 * An order whose statuses don't allow a cancellation (e.g. delivered). A paid
 * order is not one of them: its registrations are cancelled one by one
 * (ADR-0013).
 */
export function NotCancellableNotice({
  orders,
  onClose
}: {
  orders: NotCancellableOrder[];
  onClose: () => void;
}) {
  if (orders.length === 0) {
    return null;
  }
  return (
    <div className="border border-critical rounded p-4 mb-4">
      {orders.map((order) => (
        <p key={order.orderNumber} className="mb-2">
          Order #{order.orderNumber} can&apos;t be cancelled at its current status:{' '}
          {order.editUrl ? (
            <a href={order.editUrl} className="text-interactive hover:underline">
              open order #{order.orderNumber}
            </a>
          ) : (
            `order #${order.orderNumber}`
          )}
          .
        </p>
      ))}
      <a
        href="#"
        className="text-interactive"
        onClick={(e) => {
          e.preventDefault();
          onClose();
        }}
      >
        Dismiss
      </a>
    </div>
  );
}
