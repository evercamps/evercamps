export type AdminRegistrationOrderErrorCode =
  | 'NOT_FOUND'
  | 'INVALID_INPUT'
  | 'EMAIL_TAKEN'
  | 'ORDER_NOT_OPEN'
  | 'ORDER_NOT_CANCELLABLE'
  | 'ORDER_OTHER_CUSTOMER'
  | 'DUPLICATE_REGISTRATION'
  | 'CUSTOMER_CONFLICT'
  | 'CUSTOMER_REQUIRED'
  | 'ALREADY_CANCELLED';

/**
 * A refusal of the admin registration orders service the organiser can act
 * on. `details` carries what the wizard needs, e.g. the customer that already
 * has the email (EMAIL_TAKEN), so it can offer to select that customer.
 */
export class AdminRegistrationOrderError extends Error {
  readonly code: AdminRegistrationOrderErrorCode;

  readonly details: Record<string, unknown>;

  constructor(
    code: AdminRegistrationOrderErrorCode,
    message: string,
    details: Record<string, unknown> = {}
  ) {
    super(message);
    this.name = 'AdminRegistrationOrderError';
    this.code = code;
    this.details = details;
  }
}

export function isAdminRegistrationOrderError(e: unknown): e is AdminRegistrationOrderError {
  return e instanceof AdminRegistrationOrderError;
}
