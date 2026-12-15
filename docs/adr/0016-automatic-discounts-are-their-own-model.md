# Automatic discounts are their own model, not coupons without a code

A client needs €10 off each extra child registered for the same camp week, and an early bird discount, both without the customer typing a code. EverShop's coupons can't carry this: a cart holds one coupon, its calculator overwrites the discount on every line, and the coupon table is shaped around a code (`coupon` is unique and required, `used_time` is counted by a trigger on `order`, and it comes with `buyx_gety`, customer groups and categories that evercamps doesn't use). So an **automatic discount** (GLOSSARY, "Promotions") gets its own table, its own admin page under Promotion, and its own amount on each order line, next to the coupon's.

- **One shape with conditions, no rule kinds.** Every automatic discount is "€{amount} off each registration" (on a product with `manage_registrations`), when all of its conditions are met. Each condition is optional and at most once: *order placed between* two dates, and *only extra participants with the same* {variant attribute}. Without conditions it applies to every registration; with only the dates it is an early bird; with only the attribute it is a sibling discount. New conditions are added to this list in code; the organiser combines them, but can't write their own.
- **Same attribute** means the exact same option of one chosen variant attribute (ADR-0004). Registrations in one order are grouped by it; a variant without a value for it never counts. In each group every participant counts once, the one with the highest price before discounts (member price included) pays full price, and the others get the amount off their own line, so fiscal attests, which read the line's price after discount, see the reduced price.
- **Stacking.** Automatic discounts are worked out before the coupon, and the coupon applies to what is left. Automatic discounts stack on a line unless one of them has "Combines with other automatic discounts" off; then of those that don't combine, the largest wins. A line never goes below zero.
- **Orders keep a copy** of each automatic discount's name and amount, so editing, disabling or deleting one never changes a placed order, and a paid order is never recalculated when one of its registrations is cancelled.
- **Admin orders never get one,** as with coupons (ADR-0010).
- A variant attribute can't be deleted while an automatic discount uses it.

## Considered Options

- **An "automatic" flag on the coupon table.** Rejected: a cart still has a single coupon slot, so an automatic discount and a customer's coupon couldn't both apply, and every coupon validator and the usage trigger would have to learn about rows without a code.
- **Rule kinds (sibling discount, early bird) with their own forms.** Rejected: early bird is the sibling discount without one condition, and organisers should feel they can combine what they need.
- **A free condition builder ("if X and Y then Z").** Rejected: much more to build, and easy for an organiser to set up wrong.
- **Only the largest automatic discount per line.** Rejected: an early-bird booking for a second sibling should get both.

## Consequences

- An order line carries two discount amounts, the automatic one and the coupon's, and totals, the order page, emails and imports have to add them up.
- Only registrations in the same order count. Looking at a customer's earlier paid, non-cancelled registrations is a later condition for customers with an account.
