// Admin registration orders (ADR-0010): the one seam the admin API uses to
// add a registration as an order and to take a registration off.
export {
  addRegistrationAsOrder,
  type AddRegistrationInput,
  type AddRegistrationResult,
  type AdminServiceOptions,
  type OrderTarget,
  type PaymentState
} from './addRegistrationAsOrder.js';
export {
  previewTakeRegistrationOff,
  takeRegistrationOff,
  takeOffModeFor,
  type Cancellation,
  type TakeOffMode,
  type TakeOffPlan
} from './takeRegistrationOff.js';
export {
  findOpenOrders,
  getRegistrationOrderDraft,
  type OpenOrderSummary,
  type RegistrationOrderDraft
} from './wizardData.js';
export { type CustomerChoice, type NewCustomerDetails } from './customer.js';
export {
  AdminRegistrationOrderError,
  isAdminRegistrationOrderError,
  type AdminRegistrationOrderErrorCode
} from './errors.js';
export {
  getAdminCheckoutFields,
  saveAdminOrderCheckoutFields,
  type AdminCheckoutField,
  type AdminCheckoutFieldsContext
} from './checkoutFields.js';
export { type AdminParticipantField } from './participantFields.js';
