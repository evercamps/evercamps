import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from '@jest/globals';
import type { PoolClient } from '@evershop/postgres-query-builder';
import pg from 'pg';
import 'dotenv/config';
import migrateRegistrationStatus from '../../../camp/migration/Version-1.0.6.js';
import migrateCancelReason from '../../../camp/migration/Version-1.0.9.js';
import { releaseCancelledOrder } from '../../services/releaseCancelledOrder.js';
import { releaseOrderLineSeats } from '../../services/releaseOrderLineSeats.js';

// An order that becomes cancelled (#273, GLOSSARY "Cancelled order") was
// never paid: every registration on it is cancelled with the reason "Order
// cancelled", and every seat it still holds is given back. Nothing is deleted.
// Runs against the Postgres in .env, inside one transaction that is always
// rolled back, so the database is never changed.
//
// Opt-in: RUN_DB_TESTS=1. Skipped otherwise (and when the DB can't be reached).

const client = new pg.Client({
  host: process.env.DB_HOST,
  port: Number(process.env.DB_PORT) || 5432,
  user: process.env.DB_USER,
  password: process.env.DB_PASSWORD,
  database: process.env.DB_NAME
});
const connection = client as unknown as PoolClient;

async function canConnect(): Promise<boolean> {
  if (process.env.RUN_DB_TESTS !== '1') return false;
  try {
    await client.connect();
    return true;
  } catch {
    return false;
  }
}

const dbAvailable = await canConnect();
const describeDb = dbAvailable ? describe : describe.skip;

async function one<T = any>(sql: string, params: unknown[] = []): Promise<T> {
  const result = await client.query(sql, params);
  return result.rows[0] as T;
}

let seq = 0;
function unique(prefix: string): string {
  seq += 1;
  return `${prefix}-215-${Date.now()}-${seq}`;
}

interface Camp {
  productId: number;
  week1: number; // product_variant_id
  week2: number;
  week1Item: number; // inventory_item_id
  week2Item: number;
}

async function createCamp(manageStock: boolean, qty = 10): Promise<Camp> {
  const product = await one<{ product_id: number }>(
    `INSERT INTO product (sku, price, type) VALUES ($1, 230, 'simple') RETURNING product_id`,
    [unique('camp')]
  );
  await client.query(
    `INSERT INTO product_inventory (product_inventory_product_id, qty, manage_stock, stock_availability)
     VALUES ($1, $2, $3, true)
     ON CONFLICT (product_inventory_product_id) DO UPDATE SET qty = $2, manage_stock = $3`,
    [product.product_id, qty, manageStock]
  );
  const variant = async () => {
    const v = await one<{ product_variant_id: number }>(
      `INSERT INTO product_variant (product_id, sku, price, is_default) VALUES ($1, $2, 230, false)
       RETURNING product_variant_id`,
      [product.product_id, unique('week')]
    );
    const item = await one<{ inventory_item_id: number }>(
      `INSERT INTO inventory_item (variant_id, total_seats) VALUES ($1, 20) RETURNING inventory_item_id`,
      [v.product_variant_id]
    );
    return [v.product_variant_id, item.inventory_item_id];
  };
  const [week1, week1Item] = await variant();
  const [week2, week2Item] = await variant();
  return { productId: product.product_id, week1, week2, week1Item, week2Item };
}

async function createParticipant(firstName: string, lastName: string): Promise<number> {
  const row = await one<{ participant_id: number }>(
    `INSERT INTO participant (first_name, last_name) VALUES ($1, $2) RETURNING participant_id`,
    [firstName, lastName]
  );
  return row.participant_id;
}

async function createOrder(): Promise<number> {
  const row = await one<{ order_id: number }>(
    `INSERT INTO "order" (order_number, cart_id, currency, status, payment_status, shipment_status,
       sub_total, sub_total_incl_tax, sub_total_with_discount, sub_total_with_discount_incl_tax,
       total_qty, tax_amount, tax_amount_before_discount, shipping_tax_amount, grand_total)
     VALUES ($1, 0, 'EUR', 'new', 'pending', 'pending', 0, 0, 0, 0, 1, 0, 0, 0, 0)
     RETURNING order_id`,
    [unique('order')]
  );
  return row.order_id;
}

/**
 * One order line for `participants` on a variant, as orderCreator writes it:
 * order_item, a registration + order_item_registration per participant, and
 * one inventory_reservation for the line.
 */
async function addLine(
  orderId: number,
  camp: Camp,
  variantId: number,
  inventoryItemId: number,
  participants: { id: number; firstName: string; lastName: string }[]
): Promise<number[]> {
  const qty = participants.length;
  const item = await one<{ order_item_id: number }>(
    `INSERT INTO order_item (order_item_order_id, product_id, product_variant_id, product_sku, product_name,
       product_price, product_price_incl_tax, qty, final_price, final_price_incl_tax, tax_percent,
       tax_amount, tax_amount_before_discount, discount_amount, sub_total, line_total_with_discount,
       total, line_total_with_discount_incl_tax)
     VALUES ($1, $2, $3, 'camp', 'Camp', 230, 230, $4, 230, 230, 0, 0, 0, 0, 0, 0, 0, 0)
     RETURNING order_item_id`,
    [orderId, camp.productId, variantId, qty]
  );
  const registrationIds: number[] = [];
  for (const p of participants) {
    const reg = await one<{ registration_id: number }>(
      `INSERT INTO registration (registration_participant_id, registration_product_id, product_variant_id)
       VALUES ($1, $2, $3) RETURNING registration_id`,
      [p.id, camp.productId, variantId]
    );
    await client.query(
      `INSERT INTO order_item_registration (order_item_id, first_name, last_name, registration_id)
       VALUES ($1, $2, $3, $4)`,
      [item.order_item_id, p.firstName, p.lastName, reg.registration_id]
    );
    registrationIds.push(reg.registration_id);
  }
  await client.query(
    `INSERT INTO inventory_reservation (inventory_item_id, order_id, seats_held) VALUES ($1, $2, $3)`,
    [inventoryItemId, orderId, qty]
  );
  return registrationIds;
}

async function statusOf(registrationId: number): Promise<{ status: string; canceled_at: Date | null } | undefined> {
  return one(`SELECT status, canceled_at FROM registration WHERE registration_id = $1`, [registrationId]);
}

/** A line without registrations (e.g. merchandise), with its seat hold */
async function addPlainLine(
  orderId: number,
  camp: Camp,
  variantId: number,
  inventoryItemId: number,
  qty: number
): Promise<number> {
  const item = await one<{ order_item_id: number }>(
    `INSERT INTO order_item (order_item_order_id, product_id, product_variant_id, product_sku, product_name,
       product_price, product_price_incl_tax, qty, final_price, final_price_incl_tax, tax_percent,
       tax_amount, tax_amount_before_discount, discount_amount, sub_total, line_total_with_discount,
       total, line_total_with_discount_incl_tax)
     VALUES ($1, $2, $3, 'shirt', 'Shirt', 20, 20, $4, 20, 20, 0, 0, 0, 0, 0, 0, 0, 0)
     RETURNING order_item_id`,
    [orderId, camp.productId, variantId, qty]
  );
  await client.query(
    `INSERT INTO inventory_reservation (inventory_item_id, order_id, seats_held) VALUES ($1, $2, $3)`,
    [inventoryItemId, orderId, qty]
  );
  return item.order_item_id;
}

async function seatsHeld(inventoryItemId: number, orderId?: number): Promise<number> {
  const row = await one<{ seats: string }>(
    `SELECT COALESCE(SUM(seats_held), 0) AS seats FROM inventory_reservation
     WHERE inventory_item_id = $1 AND ($2::int IS NULL OR order_id = $2)`,
    [inventoryItemId, orderId ?? null]
  );
  return Number(row.seats);
}

async function qtyOf(productId: number): Promise<number> {
  return Number(
    (await one<{ qty: number }>(
      `SELECT qty FROM product_inventory WHERE product_inventory_product_id = $1`,
      [productId]
    )).qty
  );
}

describeDb('an order that becomes cancelled (#273)', () => {
  beforeAll(async () => {
    await client.query('BEGIN');
    await migrateRegistrationStatus(client);
    await migrateCancelReason(client);
  });

  afterAll(async () => {
    await client.query('ROLLBACK');
    await client.end();
  });

  beforeEach(async () => {
    await client.query('SAVEPOINT test');
  });

  afterEach(async () => {
    await client.query('ROLLBACK TO SAVEPOINT test');
  });

  it('cancels its registrations as order cancelled, keeps them, and gives back their seats', async () => {
    const camp = await createCamp(true);
    const emma = { id: await createParticipant('Emma', 'Peeters'), firstName: 'Emma', lastName: 'Peeters' };
    const order = await createOrder();
    const [reg] = await addLine(order, camp, camp.week2, camp.week2Item, [emma]);
    const qtyBefore = await qtyOf(camp.productId);

    await releaseCancelledOrder(order, connection);

    const row = await one(`SELECT status, canceled_at, cancel_reason FROM registration WHERE registration_id = $1`, [reg]);
    expect(row.status).toBe('canceled');
    expect(row.canceled_at).not.toBeNull();
    expect(row.cancel_reason).toBe('order_cancelled');
    const link = await one(`SELECT first_name FROM order_item_registration WHERE registration_id = $1`, [reg]);
    expect(link?.first_name).toBe('Emma');
    expect(await seatsHeld(camp.week2Item, order)).toBe(0);
    expect(await qtyOf(camp.productId)).toBe(qtyBefore + 1);
  });

  it("leaves the same child's registration in another order alone", async () => {
    const camp = await createCamp(false);
    const emma = { id: await createParticipant('Emma', 'Peeters'), firstName: 'Emma', lastName: 'Peeters' };
    const paidOrder = await createOrder();
    const [week1Reg] = await addLine(paidOrder, camp, camp.week1, camp.week1Item, [emma]);
    const cancelledOrder = await createOrder();
    const [week2Reg] = await addLine(cancelledOrder, camp, camp.week2, camp.week2Item, [emma]);

    await releaseCancelledOrder(cancelledOrder, connection);

    expect((await statusOf(week1Reg))?.status).toBe('active');
    expect((await statusOf(week2Reg))?.status).toBe('canceled');
    expect(await seatsHeld(camp.week1Item, paidOrder)).toBe(1);
  });

  it('gives back the seats of a line without a registration', async () => {
    const camp = await createCamp(true, 10);
    const order = await createOrder();
    await addPlainLine(order, camp, camp.week2, camp.week2Item, 2);
    const qtyBefore = await qtyOf(camp.productId);

    await releaseCancelledOrder(order, connection);

    expect(await seatsHeld(camp.week2Item, order)).toBe(0);
    expect(await qtyOf(camp.productId)).toBe(qtyBefore + 2);
  });

  it('does not give back a seat twice for a registration cancelled before', async () => {
    const camp = await createCamp(true, 10);
    const a = { id: await createParticipant('Anna', 'Maes'), firstName: 'Anna', lastName: 'Maes' };
    const b = { id: await createParticipant('Bram', 'Maes'), firstName: 'Bram', lastName: 'Maes' };
    const order = await createOrder();
    const [annaReg] = await addLine(order, camp, camp.week1, camp.week1Item, [a, b]);
    const line = await one<{ order_item_id: number }>(
      `SELECT order_item_id FROM order_item WHERE order_item_order_id = $1`,
      [order]
    );
    // Anna was cancelled earlier, and gave back her seat
    await client.query(`UPDATE registration SET status = 'canceled' WHERE registration_id = $1`, [annaReg]);
    await releaseOrderLineSeats(line.order_item_id, connection, 1);
    const qtyBefore = await qtyOf(camp.productId);

    await releaseCancelledOrder(order, connection);

    expect(await seatsHeld(camp.week1Item, order)).toBe(0);
    expect(await qtyOf(camp.productId)).toBe(qtyBefore + 1);
  });

  it('restores product_inventory.qty only when the product manages stock', async () => {
    const managed = await createCamp(true, 10);
    const unmanaged = await createCamp(false, 10);
    const order = await createOrder();
    await addPlainLine(order, managed, managed.week1, managed.week1Item, 1);
    await addPlainLine(order, unmanaged, unmanaged.week1, unmanaged.week1Item, 1);
    const managedBefore = await qtyOf(managed.productId);
    const unmanagedBefore = await qtyOf(unmanaged.productId);

    await releaseCancelledOrder(order, connection);

    expect(await qtyOf(managed.productId)).toBe(managedBefore + 1);
    expect(await qtyOf(unmanaged.productId)).toBe(unmanagedBefore);
  });
});
