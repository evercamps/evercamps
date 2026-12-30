# Personal data is anonymised, not deleted, in two periods

Orders must be kept for accounting for 10 years, but data about families and children should not be kept that long. Deleting a customer would break their orders, so core anonymises instead, in two periods, both settings:

1. **Personal data period** (default 3 years since the customer's last order). The customer is anonymised: name, email (`anonymised-<id>@invalid`), password, phone numbers, addresses, and the account disabled. So are their participants (name, birth date, membership number, every participant field answer) and the participant data on their registrations (names and answers, including the answers to registration fields).
2. **Accounting period** (default 10 years after each order). That order's email, name and billing and shipping addresses are anonymised. Amounts, lines and dates stay.

A nightly cron job applies both. An admin can also anonymise a customer immediately ("Anonymise now", confirmed by typing the email), for example on a GDPR request; it warns when orders are still within the accounting period, whose order data then stays until that period ends.

Plugins take part through a hook: they clear their own data for the customer or participant, such as the national numbers of the belgian-administration plugin (ADR 0012).

## Considered Options

- **Delete customers and participants.** Rejected: orders, registrations and attests refer to them and must stay.
- **One period for everything.** Rejected: it would keep children's data as long as invoices (10 years).

## Consequences

- An anonymised customer can't log in. A parent who comes back later is a new customer (ADR 0007), with new participants.
- Reports on old orders still have amounts and products, but no names or contact data once each period has passed.
- Participant data on registrations is anonymised in the first period, so an order within the accounting period can show "Anonymised participant" on its lines.
