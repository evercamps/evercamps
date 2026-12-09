import React from 'react';
import { toast } from 'react-toastify';
import {
  cancelRegistration,
  confirmationText,
  fetchTakeOffPlan
} from './cancelRegistration';

interface CancelRegistrationLinkProps {
  takeOffApi: string;
  takeOffPreviewApi: string;
}

// Cancels one registration from its order line on the order page, through
// the same preview and confirmation as the participant page (ADR-0010,
// ADR-0013). Reloads the order afterwards.
export function CancelRegistrationLink({
  takeOffApi,
  takeOffPreviewApi
}: CancelRegistrationLinkProps) {
  const [busy, setBusy] = React.useState(false);

  const onClick = async (e: React.MouseEvent) => {
    e.preventDefault();
    if (busy) {
      return;
    }
    let plan;
    try {
      plan = await fetchTakeOffPlan(takeOffPreviewApi);
    } catch (err: any) {
      toast.error(err.message);
      return;
    }
    if (plan.mode === 'order_not_cancellable') {
      toast.error(`Order #${plan.order?.orderNumber} can't be cancelled at its current status.`);
      return;
    }
    if (!window.confirm(confirmationText([plan]))) {
      return;
    }
    setBusy(true);
    const outcome = await cancelRegistration(takeOffApi);
    setBusy(false);
    if (!outcome.ok) {
      toast.error(outcome.error ?? `Order #${outcome.notCancellable?.orderNumber} can't be cancelled.`);
      return;
    }
    window.location.reload();
  };

  return (
    <a href="#" className="text-critical hover:underline" onClick={onClick}>
      {busy ? 'Cancelling…' : 'Cancel registration'}
    </a>
  );
}
