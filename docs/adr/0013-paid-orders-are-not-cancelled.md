# A paid order is not cancelled: its registrations are, and refunds are recorded separately

Once an order is paid, the organiser no longer cancels the order. They cancel its registrations, each on its own, and record any money paid back as a refund on the order. Cancelling a registration on a paid order releases its seat, marks the registration cancelled and logs an order activity; the order, its total and its payment status stay as they were. A refund is all or part of what was paid, never more than the net paid (paid minus earlier refunds). It goes back through Mollie for a Mollie order, or is recorded by the organiser for an offline order. The order then becomes partially refunded or refunded. Organisers often keep an administrative fee, so "the camp is off" and "how much went back" are two separate facts, and the order has to show both. Only an unpaid order (pending, or an open admin order) can still be cancelled as a whole.

## Considered Options

- **Cancel the paid order as a whole and refund in the same step.** Rejected: cancelling overwrites the payment status with `canceled`, so the order no longer shows that it was paid or how much was refunded. It also can't express a kept fee, and it cancels every registration when often only one child drops out.
- **Taking a registration off a paid order lowers the order total, as on an open order (ADR-0010).** Rejected: the total of a paid order is what the customer paid. Lowering it would make the order disagree with the payment provider and the payment transactions, and would hide the fee that was kept.

## Consequences

- This replaces the line in ADR-0010 that a paid order "is still only cancelled as a whole". The participant page, the registration grid and the order page can cancel a single registration on a paid order. A paid or (partially) refunded order shows no "Cancel Order".
- The order status keeps following the payment: paid or partially refunded leads to Completed, fully refunded to Closed, even when every registration is cancelled. "Canceled" means an order cancelled before it was paid.
- `refunded` and `partial_refunded` are order payment statuses in the order module, not something a payment module adds. The payment summary shows a Refunded line and a Net paid line under the total.
- A Mollie refund counts from the moment it is requested; Mollie's webhook removes a refund that fails. A refund recorded for an offline order counts immediately.
- No email is sent for a refund or for a registration cancelled on a paid order.
- Fiscal attests already leave out cancelled registrations, so a kept fee gives no attest.
