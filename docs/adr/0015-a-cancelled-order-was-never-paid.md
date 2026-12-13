# A cancelled order was never paid; a paid order is only refunded

An order's status used to follow EverShop: a refund closed the order, a payment the customer abandoned at Mollie left the order processing with its seats held, and a paid order could neither be cancelled nor have one registration cancelled from it. For a camp, whether an order is paid and whether a child still comes are separate questions, so the order statuses now only say what happened to the money, and registrations follow them only where that is safe (GLOSSARY, "Orders").

- **A cancelled order was never paid** and owes nothing. A payment that is cancelled or expires at the provider cancels the order, whatever it had to ship, and so does the organiser cancelling an unpaid order. When an order becomes cancelled, whoever cancels it, all its registrations are cancelled with the reason "Order cancelled" and every seat it held is given back. It happens where the order status changes, so every payment method gets it. A cancelled order is final: money that still arrives for it is logged for the organiser to refund.
- **A paid order is never cancelled, only refunded.** A refund, full or partial, changes only the payment status; the order stays completed and its registrations stay active. The order page says which registrations are still active after a full refund. `closed` is no longer set.
- **One registration** can be cancelled on its own only once its order is paid. The organiser gives a reason (illness, withdrawn by the parent, moved to another week, other), and the order and its money don't change. On an open order (ADR-0010) the organiser can still take a line off before payment, which lowers the total. On any other unpaid order a single registration can't be cancelled: the organiser cancels the order.
- **A failed payment** leaves the order new, so the customer can try again; it is logged.
- Only the organiser's cancellation is emailed to the customer, not a payment the customer abandoned.

A seat follows its registration, so the seats held on a variant are its active registrations, and the Used column on the product page and the storefront's free seats both read those seat holds.

## Considered Options

- **Keep EverShop's statuses (`closed` after a refund, cancelled only with a cancelled shipment).** Rejected: an abandoned Mollie payment kept its seats indefinitely, and "closed" was a second word for "refunded".
- **Cancelling or refunding an order leaves its registrations active, the organiser cancels them one by one (an earlier version of this ADR).** Rejected for cancelled orders: such an order was never paid, so its registrations never really held a place, and abandoned payments would need cleaning up by hand.
- **Cancel one registration on any order, paid or not.** Rejected: on an unpaid storefront order the customer would still be asked to pay the full amount for a child who no longer comes.
- **A separate status for a registration whose order was never paid.** Rejected: both mean the registration holds no place; the reason ("Order cancelled") tells them apart.

## Consequences

- Orders cancelled or refunded before this change can be inconsistent (cancelled payment but still processing, seats held, `closed`); they are checked and fixed by hand.
- Stripe never cancels a failed payment by itself, so such an order keeps its seats until the organiser cancels it.
- A refunded order can keep active registrations. Fiscal attests have to decide what such a registration gets (#259).
