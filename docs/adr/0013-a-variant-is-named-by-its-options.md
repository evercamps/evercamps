# A variant is named by its options and has no title of its own

A variant used to have a free-text title that the admin typed or that was copied from its options when the variant was created. It mostly repeated the options ("Week 1 zomer 2027"), went stale when an option was renamed, and when it was empty several screens showed nothing for the variant. We dropped it. A variant is now named by its options, joined in attribute order with an en dash: "Week 1 – zomer 2027". Where a product and a variant share one line, a colon separates them: "Zomerkamp: Week 1 – zomer 2027". A variant without options has no name; customers see the product name alone and the admin falls back to the sku.

Because the options are now the only thing that tells variants apart, a product with more than one variant can't save a variant without options. Two variants with the same options were already refused.

## Considered Options

- **Keep the title as an optional override.** Rejected: it brings back the cases this decision removes, a name that is sometimes empty and sometimes different from the options. If an option reads badly, rename the option.
- **Keep a copy of the name on the order line at order time.** Rejected for now: nothing kept a copy before either, and renaming an option is almost always a correction that old orders should show too. It can be added if attests or invoices ever need the name as it was.
- **Check existing titles against the options before dropping the column.** Not done: titles that were edited by hand and differ from the options are lost, and we accepted that.

## Consequences

- The `product_variant.title` column is gone (catalog migration 1.2.0). `variantTitle` in GraphQL is now `variantLabel` on cart items, order items and registrations; `ProductVariant.title` is removed.
- The registration email placeholder `{{ variant.title }}` is now `{{ variant.name }}`.
- An existing product that already has a variant without options next to other variants keeps working. The admin marks that variant, and saving it is refused until it gets its options.
- The fiscal attests fall back to the last year in the variant's name, now its options, when a registration has no dated period.
