import { execute } from '@evershop/postgres-query-builder';
import type { PoolClient } from '@evershop/postgres-query-builder';

/**
 * SQL condition: the order line `oi` is active, i.e. none of its
 * registrations was taken off (a registration line holds one registration,
 * ADR-0006). Lines without registrations are always active.
 */
export const ACTIVE_ORDER_LINE_SQL = `NOT EXISTS (
  SELECT 1
  FROM order_item_registration oir_c
  JOIN registration r_c ON r_c.registration_id = oir_c.registration_id
  WHERE oir_c.order_item_id = oi.order_item_id
    AND r_c.status = 'canceled'
)`;

/**
 * Recalculates the order's totals from its active lines, the same sums the
 * cart makes (lines already hold their price, tax and discount). Used when an
 * organiser adds a registration to an open order or takes one off
 * (ADR-0010). The order number and history stay. Runs in the caller's
 * transaction.
 */
export async function recalculateOrderTotals(
  orderId: number,
  connection: PoolClient
): Promise<void> {
  const id = Number(orderId);
  if (!Number.isInteger(id)) {
    throw new Error('Invalid order id');
  }
  await execute(
    connection,
    `UPDATE "order" o
     SET sub_total = t.sub_total,
         sub_total_incl_tax = t.sub_total_incl_tax,
         discount_amount = t.discount_amount,
         tax_amount = t.tax_amount,
         tax_amount_before_discount = t.tax_amount_before_discount,
         sub_total_with_discount = t.sub_total_with_discount,
         sub_total_with_discount_incl_tax = t.sub_total_with_discount_incl_tax,
         total_qty = t.total_qty,
         total_tax_amount = t.tax_amount + COALESCE(o.shipping_tax_amount, 0),
         grand_total = t.sub_total_with_discount_incl_tax + COALESCE(o.shipping_fee_incl_tax, 0),
         updated_at = NOW()
     FROM (
       SELECT
         COALESCE(SUM(oi.line_total), 0) AS sub_total,
         COALESCE(SUM(oi.line_total_incl_tax), 0) AS sub_total_incl_tax,
         COALESCE(SUM(oi.discount_amount), 0) AS discount_amount,
         COALESCE(SUM(oi.tax_amount), 0) AS tax_amount,
         COALESCE(SUM(oi.tax_amount_before_discount), 0) AS tax_amount_before_discount,
         COALESCE(SUM(oi.line_total_with_discount), 0) AS sub_total_with_discount,
         COALESCE(SUM(oi.line_total_with_discount_incl_tax), 0) AS sub_total_with_discount_incl_tax,
         COALESCE(SUM(oi.qty), 0) AS total_qty
       FROM order_item oi
       WHERE oi.order_item_order_id = ${id}
         AND ${ACTIVE_ORDER_LINE_SQL}
     ) t
     WHERE o.order_id = ${id}`
  );
}
