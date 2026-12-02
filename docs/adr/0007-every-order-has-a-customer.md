# Every order has a customer, created silently when needed; customers claim it through "forgot password"

A participant must belong to a customer, and the organiser needs the customer's address and phone number, but most parents book without an account. When an order is placed we therefore always resolve it to a customer row: the logged-in customer, otherwise the customer with the cart's email, otherwise a new one created on the spot with a random password and no welcome email (as the WooCommerce import already does). The billing address, with its phone number, is saved to that customer's addresses. A customer who later wants to log in sets a password through the existing "forgot password" flow, which proves they own the email address; registering with an email that already has a customer is refused with a message pointing there.

## Considered Options

- **Keep guests as an email only (participant `customer_email`, order `customer_id` null).** Rejected: the participant, address and phone number have no customer to belong to, and every query has to handle two kinds of customer.
- **A customer row without a password (nullable password) or with an "is guest" flag.** Rejected: needs schema and login changes, while a random password nobody knows behaves the same.
- **Let registration claim an existing customer directly.** Rejected: anyone who knows an email address could register with it and see that customer's participants and orders. The reset link proves ownership for free.

## Consequences

- A customer with and without an account look the same in the admin; nothing records whether someone ever logged in.
- A guest who orders with the email of an existing customer adds to that customer (participants, addresses), as already decided for participants (#216).
- Creating the customer must cope with two orders for the same new email at the same time (unique email), and store the email as it is looked up: trimmed and lowercase.
- Guest orders placed before this change are not backfilled; they keep `customer_id` null and their participants keep matching by `customer_email`.
- The reset password email still speaks of "resetting" a password the customer never chose.
