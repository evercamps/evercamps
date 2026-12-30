export interface AnswerContext {
  user?: unknown;
  customer?: { customer_id?: number; customerId?: number } | null;
}

/**
 * Answers are personal data: only an admin user (admin endpoint) or the
 * participant's own customer sees them.
 */
export function canSeeAnswers(
  participantCustomerId: number | string | null | undefined,
  context: AnswerContext | null | undefined
): boolean {
  if (context?.user) {
    return true;
  }
  const customerId = context?.customer?.customer_id ?? context?.customer?.customerId;
  return !!customerId && !!participantCustomerId && Number(customerId) === Number(participantCustomerId);
}
