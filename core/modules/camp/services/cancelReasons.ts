/**
 * Why a registration was cancelled (GLOSSARY "Cancelled registration"). The
 * organiser picks one of the first four when cancelling a registration on a
 * paid order; `order_cancelled` is given to the registrations of a cancelled
 * order, and `taken_off` to one taken off an open order before payment. A no-show is not a cancellation: it is
 * recorded as Attendance.
 */
export const CANCEL_REASONS = {
  illness: 'Illness',
  withdrawn: 'Withdrawn by the parent',
  moved: 'Moved to another week',
  other: 'Other',
  order_cancelled: 'Order cancelled',
  taken_off: 'Taken off the open order'
} as const;

export type CancelReason = keyof typeof CANCEL_REASONS;

/** The reasons the organiser can choose from */
export const ORGANISER_CANCEL_REASONS: CancelReason[] = ['illness', 'withdrawn', 'moved', 'other'];

export const ORDER_CANCELLED: CancelReason = 'order_cancelled';

/** An organiser editing an open order before it is paid (ADR-0010) */
export const TAKEN_OFF: CancelReason = 'taken_off';

export function cancelReasonLabel(reason: string | null | undefined): string | null {
  if (!reason) return null;
  return (CANCEL_REASONS as Record<string, string>)[reason] ?? reason;
}
