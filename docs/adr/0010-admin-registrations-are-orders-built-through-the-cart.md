# A registration added in the admin is an order, built through the cart

An organiser used to add a registration from the participant page as a bare `registration` row, with no order, no seat hold and no payer. Revenue, fiscal attests and free seats never saw it, so the shop could overbook and every such registration needed a manual amount at attest time. Now every registration added in the admin comes with an order. The admin builds a cart on the server and runs the same `createOrder` as checkout, so price, member price, tax, order number, `order_item_registration`, the seat hold (`inventory_reservation`) and the customer resolution of ADR-0007 work exactly as for a parent. The admin only adds exceptions to that path: the organiser may overwrite a line's price (0 included), no billing address or phone number is required, there are no coupons, and the payment method is `manual`, which the storefront never offers and the existing offline capture accepts. Such an order can stay **open** (unpaid) so that the organiser can add registrations of the same customer to it or take one off; a new line is priced through a cart in the same way and then appended, and the order's totals are recalculated from its active lines.

## Considered Options

- **A separate `createAdminOrder` service that writes `order`, `order_item` and the rest itself (0.0.2 analysis, option A).** Rejected: two ways to create an order would drift apart in tax, totals, order numbers and seat holds, and every later change to checkout would have to be made twice.
- **Registration only, with a price, payer and payment flag on `registration` (0.0.2 analysis, option B).** Rejected: a second model for money that every report, the order list and the attests would have to learn about.
- **Reuse the `cod` payment method.** Rejected: a deployment may switch cash on delivery off or rename it, and the order list and attests should show that the organiser made the order, not that a parent chose to pay cash.
- **One order per registration, never changed after it is placed.** Rejected: an organiser booking siblings over the phone wants one order with one amount owed.

## Consequences

- `createRegistration` stays only for the importer; the admin route no longer creates a bare registration. Registrations added before this change keep no order, show "No order" and can still be deleted; they are not backfilled.
- Only open orders change after they are placed: payment status `pending` and payment method `manual`. A pending Mollie or Stripe order is never extended, because its payment at the provider was opened for a fixed amount. Paying an open order (Paid offline) pays the whole order; there is no partial payment.
- Taking a registration off an open order cancels that registration and releases its seat while the order itself stays; a paid order or a storefront order is still only cancelled as a whole. Adding and removing lines are logged as order activity.
- A full variant gives a warning, not a block: the organiser may book over capacity on purpose, and the seat is still held, so the storefront stays correct.
- With "Notify customer" ticked the customer gets the order confirmation (again, with every line). The organiser's new order email and the separate registration confirmation are not sent.
- The wizard asks participant fields as ADR-0009 places them, prefilled from the participant and never required, since "Required" applies only to parents. Checkout fields, such as the payer's national number, are asked once when a new order is created, optional and prefilled from the customer, so attests for admin orders know their payer; adding to an open order doesn't ask them again.
- A customer the organiser creates needs only a first name, last name and email; an email that already has a customer is refused with an offer to select that customer instead.
