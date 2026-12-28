# One display order for all products, set as a number

Organisers want to choose the order in which products appear on the storefront. Shopify keeps a separate manual order for each collection, sorted by drag-and-drop. evercamps instead has one **display order** (GLOSSARY, "Catalog") for all products: a whole number on the product, lower first, with ties shown newest first. Every storefront list follows it by default: the shop page, category pages (including products from subcategories), search, collection pages and the homepage collection widget. A customer can still sort by price or name. A camp catalogue is small, a product has one category whose page also shows its subcategories' products, and `/shop` and search would still need a default under a per-collection order.

- **A number, not drag-and-drop.** The organiser edits it inline in the admin product grid, where the column can also be sorted, and on the product form. The admin grid keeps newest first as its default sort.
- **A product starts at 10,** new and existing alike, so 0–9 leave room to move a product ahead without renumbering the rest. Because ties show newest first, the storefront looks the same as before until someone changes a number.

## Considered Options

- **One order per collection, like Shopify.** Rejected: most lists aren't collections, and the catalogue is too small to need it.
- **One order per category.** Rejected: a category page also shows its subcategories' products, so several orders would have to be merged.
- **A drag-and-drop page.** Rejected in favour of a number the organiser can set from the grid they already use.

## Consequences

- Variants are not ordered by this. They keep their own order on the product page.
- The query builder sorts on only one column, so the tie-break on newest first needs a workaround in `ProductCollection`.
