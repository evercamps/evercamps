import {
  commit,
  insert,
  rollback,
  startTransaction
} from '@evershop/postgres-query-builder';
import type { PoolClient } from '@evershop/postgres-query-builder';
import { getConnection } from '../../../../lib/postgres/connection.js';
import { productAndVariant, variantLabelSql } from '../../../catalog/services/product/variantLabel.js';
import { AdminRegistrationOrderError } from './errors.js';

export interface VariantInfo {
  product_variant_id: number;
  product_id: number;
  /** The variant's name (its options); null when it has none */
  variant_label: string | null;
  sku: string;
  price: string | number;
  member_price: string | number | null;
  status: boolean | null;
  inventory_item_id: number | null;
  total_seats: number | null;
  reserved_seats: number;
  manage_stock: boolean | null;
}

/**
 * The variant to register for: the one given (it must belong to the
 * product), otherwise the product's default variant. With its seats.
 */
export async function loadVariant(
  connection: PoolClient,
  productId: number,
  variantId?: number | null
): Promise<VariantInfo> {
  const params: unknown[] = [productId];
  let where = 'pv.product_id = $1 AND pv.is_default = TRUE';
  if (variantId) {
    params.push(variantId);
    where = 'pv.product_id = $1 AND pv.product_variant_id = $2';
  }
  const { rows } = await connection.query(
    `SELECT pv.product_variant_id, pv.product_id, ${variantLabelSql('pv.product_variant_id')} AS variant_label,
            pv.sku, pv.price, pv.member_price,
            pv.status, ii.inventory_item_id, ii.total_seats, pi.manage_stock,
            COALESCE((
              SELECT SUM(ir.seats_held) FROM inventory_reservation ir
              WHERE ir.inventory_item_id = ii.inventory_item_id AND ir.expires_at IS NULL
            ), 0)::int AS reserved_seats
     FROM product_variant pv
     LEFT JOIN inventory_item ii ON ii.variant_id = pv.product_variant_id
     LEFT JOIN product_inventory pi ON pi.product_inventory_product_id = pv.product_id
     WHERE ${where}
     LIMIT 1`,
    params
  );
  const variant = rows[0];
  if (!variant) {
    throw new AdminRegistrationOrderError(
      'NOT_FOUND',
      variantId ? 'This variant does not belong to the product' : 'This product has no variant to register for'
    );
  }
  return variant;
}

/** Free seats of the variant, or null when its seats aren't counted */
export function freeSeats(variant: VariantInfo): number | null {
  if (variant.manage_stock !== true || variant.inventory_item_id === null) {
    return null;
  }
  return Number(variant.total_seats ?? 0) - Number(variant.reserved_seats ?? 0);
}

export function isFull(variant: VariantInfo): boolean {
  const free = freeSeats(variant);
  return free !== null && free < 1;
}

/** Adds an event in the caller's transaction (subscribers run after commit) */
export async function addEvent(
  connection: PoolClient,
  name: string,
  data: Record<string, unknown>
): Promise<void> {
  await insert('event').given({ name, data }).execute(connection, false);
}

export async function addOrderActivity(
  connection: PoolClient,
  orderId: number,
  comment: string,
  customerNotified = false
): Promise<void> {
  await insert('order_activity')
    .given({
      order_activity_order_id: orderId,
      comment,
      customer_notified: customerNotified ? 1 : 0
    })
    .execute(connection, false);
}

/**
 * Runs `work` in a transaction: the caller's (when a connection is given,
 * nothing is committed or rolled back here) or a new one. A given
 * connection must be marked as in a transaction (`startTransaction` of the
 * query builder), or the query builder releases it after a query.
 */
export async function inTransaction<T>(
  connection: PoolClient | undefined,
  work: (connection: PoolClient) => Promise<T>
): Promise<T> {
  if (connection) {
    return work(connection);
  }
  const own = await getConnection();
  await startTransaction(own);
  try {
    const result = await work(own);
    await commit(own);
    return result;
  } catch (e) {
    await rollback(own);
    throw e;
  }
}

export interface OrderLine {
  orderItemId: number;
  productId: number;
  productVariantId: number | null;
  productName: string;
  productSku: string;
  qty: number;
  finalPriceInclTax: number;
  lineTotalInclTax: number;
  registrationId: number | null;
  registrationUuid: string | null;
  registrationStatus: string | null;
  firstName: string | null;
  lastName: string | null;
}

export interface OrderWithLines {
  orderId: number;
  uuid: string;
  orderNumber: string;
  customerId: number | null;
  paymentMethod: string | null;
  paymentStatus: string;
  status: string;
  grandTotal: number;
  currency: string;
  lines: OrderLine[];
}

export async function loadOrderWithLines(
  connection: PoolClient,
  orderId: number
): Promise<OrderWithLines> {
  const { rows: orders } = await connection.query(`SELECT * FROM "order" WHERE order_id = $1`, [orderId]);
  const order = orders[0];
  if (!order) {
    throw new AdminRegistrationOrderError('NOT_FOUND', 'Order not found');
  }
  const { rows } = await connection.query(
    `SELECT oi.order_item_id, oi.product_id, oi.product_variant_id, oi.product_name, oi.product_sku, oi.qty,
            oi.final_price_incl_tax, oi.line_total_with_discount_incl_tax,
            oir.first_name, oir.last_name, r.registration_id, r.uuid AS registration_uuid, r.status AS registration_status
     FROM order_item oi
     LEFT JOIN order_item_registration oir ON oir.order_item_id = oi.order_item_id
     LEFT JOIN registration r ON r.registration_id = oir.registration_id
     WHERE oi.order_item_order_id = $1
     ORDER BY oi.order_item_id, oir.order_item_registration_id`,
    [orderId]
  );
  return {
    orderId: order.order_id,
    uuid: order.uuid,
    orderNumber: String(order.order_number),
    customerId: order.customer_id,
    paymentMethod: order.payment_method,
    paymentStatus: order.payment_status,
    status: order.status,
    grandTotal: Number(order.grand_total),
    currency: order.currency,
    lines: rows.map((r: any) => ({
      orderItemId: r.order_item_id,
      productId: r.product_id,
      productVariantId: r.product_variant_id,
      productName: r.product_name,
      productSku: r.product_sku,
      qty: Number(r.qty),
      finalPriceInclTax: Number(r.final_price_incl_tax),
      lineTotalInclTax: Number(r.line_total_with_discount_incl_tax),
      registrationId: r.registration_id,
      registrationUuid: r.registration_uuid,
      registrationStatus: r.registration_status,
      firstName: r.first_name,
      lastName: r.last_name
    }))
  };
}

/** "Emma Peeters (Surf camp: Week 1 – zomer 2027)" */
export function describeRegistration(
  firstName: string | null,
  lastName: string | null,
  productName: string | null,
  variantLabel?: string | null
): string {
  const who = [firstName, lastName].filter(Boolean).join(' ');
  const what = productAndVariant(productName, variantLabel);
  return what ? `${who} (${what})` : who;
}
