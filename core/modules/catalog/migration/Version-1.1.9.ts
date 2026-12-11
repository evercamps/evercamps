import { execute } from '@evershop/postgres-query-builder';

// Stock of a product (#242, see GLOSSARY.md), so the admin products overview
// can show and sort by it. Counts like the storefront's bookableVariants
// (ProductVariant.resolvers.ts): keep the two in step.
export default async (connection: any) => {
  // product_stock reads inventory_reservation, which the oms module creates.
  // On an empty database catalog migrates before oms, so the function bodies
  // are not checked against the tables now (only for this transaction); they
  // are checked when the functions run, when every module's tables exist.
  await execute(connection, `SET LOCAL check_function_bodies = off`);

  // A variant is past when the period of its dated option has ended, or -
  // without dates - when one of its options is of an earlier year
  // ("Week 1 zomer 2025").
  await execute(
    connection,
    `CREATE OR REPLACE FUNCTION variant_is_past(p_variant_id INT) RETURNS BOOLEAN
     LANGUAGE sql STABLE AS $$
       SELECT CASE
         WHEN bool_or(ao.start_date IS NOT NULL AND ao.end_date IS NOT NULL)
           THEN MAX(ao.end_date) FILTER (WHERE ao.start_date IS NOT NULL) < CURRENT_DATE
         ELSE COALESCE(
           bool_or(substring(ao.option_text FROM '\\s(\\d{4})$')::INT < EXTRACT(YEAR FROM CURRENT_DATE)),
           false
         )
       END
       FROM variant_attribute_value vav
       JOIN attribute_option ao ON ao.attribute_option_id = vav.option_id
       WHERE vav.variant_id = p_variant_id
     $$`
  );

  // NULL when the product does not manage its stock. Otherwise the seats still
  // free (total minus confirmed reservations; cart holds still count as free)
  // over the enabled variants that are not past. A full or overbooked variant
  // adds 0.
  await execute(
    connection,
    `CREATE OR REPLACE FUNCTION product_stock(p_product_id INT) RETURNS INT
     LANGUAGE sql STABLE AS $$
       SELECT CASE WHEN pi.manage_stock THEN
         COALESCE((
           SELECT SUM(GREATEST(
             ii.total_seats - COALESCE((
               SELECT SUM(r.seats_held)
               FROM inventory_reservation r
               WHERE r.inventory_item_id = ii.inventory_item_id
                 AND r.expires_at IS NULL
             ), 0),
             0
           ))
           FROM product_variant pv
           JOIN inventory_item ii ON ii.variant_id = pv.product_variant_id
           WHERE pv.product_id = p_product_id
             AND pv.status = true
             AND NOT variant_is_past(pv.product_variant_id)
         ), 0)::INT
       END
       FROM product_inventory pi
       WHERE pi.product_inventory_product_id = p_product_id
     $$`
  );
};
