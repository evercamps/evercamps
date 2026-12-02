# An age range is a multiselect product attribute with one option per age

Camps are meant for overlapping age ranges (6–12, 6–14, 8–14, ...), and parents want to find what their child of, say, 8 can join. We model the age range as an ordinary multiselect product attribute whose options are single ages written as whole numbers ("3", "4", ... "16"), created youngest first; a product ticks every age it accepts. Filtering by one age is then the existing option filter, once multiselect attributes can be filterable like select attributes, and a later registration check only has to test whether the participant's age is one of the product's ticked ages. On the storefront, a multiselect whose chosen options are consecutive whole numbers is shown as a range, "6 – 12".

## Considered Options

- **A new "range" attribute type (minimum and maximum age).** Rejected: it needs new storage, a new admin input, a number filter and its own query, only to save the organiser from ticking a few boxes.
- **A select attribute with range options ("6–12", "8–14").** Rejected: ranges overlap, so a parent looking for an 8-year-old has to tick every range that contains 8, and the shop can't reason about the numbers.
- **Age groups as variants.** Rejected: the age range belongs to the whole camp, not to a bookable option with its own price and seats.

## Consequences

- Multiselect attributes marked filterable show up in the storefront filters, not only age; ticking several options shows products that match any of them.
- The consecutive-numbers display rule applies to every multiselect, not only age.
- Age options must stay plain whole numbers; text such as "6 jaar" would break the range display and the later age check.
- Checking a participant's age at registration (from their birth date) is not built yet; birth date is still an optional participant field.
