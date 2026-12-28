# One display order for all products, stored as a number

Organisers want to choose the order in which products appear on the storefront. Shopify keeps a separate manual order for each collection, sorted by drag-and-drop. evercamps instead has one **display order** (GLOSSARY, "Catalog") for all products: a whole number on the product, lower first, with ties shown newest first. Every storefront list follows it by default: the shop page, category pages (including products from subcategories), search, collection pages and the homepage collection widget. A customer can still sort by price or name. A camp catalogue is small, a product has one category whose page also shows its subcategories' products, and `/shop` and search would still need a default under a per-collection order.

- **Stored as a number, set by drag-and-drop.** The organiser drags the products into place on a separate Display order page in the admin, which lists only what the storefront shows (enabled and visible, sold out or not). Saving numbers them 10, 20, 30, … in that order; products that aren't listed keep their number. The steps of 10 leave room to slot one product in between with the number on the product form. The admin product grid doesn't show the number; it links to the Display order page and keeps listing newest first. Editing the number inline in the grid was tried first and turned out awkward to use.
- **A product starts at 10,** new and existing alike, so 0–9 leave room to move a product ahead without renumbering the rest. Because ties show newest first, the storefront looks the same as before until someone changes a number.

## Considered Options

- **One order per collection, like Shopify.** Rejected: most lists aren't collections, and the catalogue is too small to need it.
- **One order per category.** Rejected: a category page also shows its subcategories' products, so several orders would have to be merged.
- **Only a number, edited inline in the product grid.** Tried first and replaced: putting a whole list in order one number at a time, across grid pages, was too awkward.
- **Drag-and-drop without a stored number.** Rejected: the number on the product form lets an organiser place one product without dragging, and new products need a place (10) before anyone has dragged them.

## Consequences

- Variants are not ordered by this. They keep their own order on the product page.
- The query builder sorts on only one column, so the tie-break on newest first needs a workaround in `ProductCollection`.
