import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from '@jest/globals';
import { select } from '@evershop/postgres-query-builder';
import type { PoolClient } from '@evershop/postgres-query-builder';
import pg from 'pg';
import 'dotenv/config';
import migrateProductStock from '../../migration/Version-1.1.9.js';
import {
  getQuantityLeft,
  isProductInStock,
  onlyListedProducts,
  PRODUCT_STOCK
} from '../../services/product/productStock.js';

// Stock of a product (#242, see GLOSSARY.md): how many more of its variants
// can still be sold, as the admin products overview shows it. Counts the same
// way as the storefront's bookableVariants.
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
  return `${prefix}-242-${Date.now()}-${seq}`;
}

let groupId: number;
let weekId: number;

async function createProduct(manageStock: boolean, available = true): Promise<number> {
  const product = await one<{ product_id: number }>(
    `INSERT INTO product (sku, price, type, group_id) VALUES ($1, 230, 'configurable', $2) RETURNING product_id`,
    [unique('camp'), groupId]
  );
  await client.query(
    `INSERT INTO product_inventory (product_inventory_product_id, manage_stock, stock_availability)
     VALUES ($1, $2, $3)
     ON CONFLICT (product_inventory_product_id)
     DO UPDATE SET manage_stock = $2, stock_availability = $3`,
    [product.product_id, manageStock, available]
  );
  return product.product_id;
}

interface VariantOptions {
  seats?: number | null; // null: no inventory item at all
  enabled?: boolean;
  booked?: number;
  inCart?: number;
  // The variant's week: a dated option, or an undated one by its text
  week?: { text: string; startDate?: string; endDate?: string };
}

async function addVariant(productId: number, options: VariantOptions = {}): Promise<number> {
  const { seats = 10, enabled = true, booked = 0, inCart = 0, week } = options;
  const variant = await one<{ product_variant_id: number }>(
    `INSERT INTO product_variant (product_id, sku, price, is_default, status) VALUES ($1, $2, 230, false, $3)
     RETURNING product_variant_id`,
    [productId, unique('week'), enabled]
  );
  const variantId = variant.product_variant_id;

  if (week) {
    const option = await one<{ attribute_option_id: number }>(
      `INSERT INTO attribute_option (attribute_id, attribute_code, option_text, start_date, end_date)
       VALUES ($1, 'test_242_week', $2, $3, $4) RETURNING attribute_option_id`,
      [weekId, week.text, week.startDate ?? null, week.endDate ?? null]
    );
    await client.query(
      `INSERT INTO variant_attribute_value (variant_id, attribute_id, option_id) VALUES ($1, $2, $3)`,
      [variantId, weekId, option.attribute_option_id]
    );
  }

  if (seats === null) return variantId;
  const item = await one<{ inventory_item_id: number }>(
    `INSERT INTO inventory_item (variant_id, total_seats) VALUES ($1, $2) RETURNING inventory_item_id`,
    [variantId, seats]
  );
  if (booked > 0) {
    await client.query(
      `INSERT INTO inventory_reservation (inventory_item_id, order_id, seats_held) VALUES ($1, $2, $3)`,
      [item.inventory_item_id, await createOrder(), booked]
    );
  }
  if (inCart > 0) {
    await client.query(
      `INSERT INTO inventory_reservation (inventory_item_id, order_id, seats_held, expires_at)
       VALUES ($1, $2, $3, NOW() + INTERVAL '15 minutes')`,
      [item.inventory_item_id, await createOrder(), inCart]
    );
  }
  return variantId;
}

async function createOrder(): Promise<number> {
  const order = await one<{ order_id: number }>(
    `INSERT INTO "order" (order_number, cart_id, currency, status, payment_status, shipment_status,
       sub_total, sub_total_incl_tax, sub_total_with_discount, sub_total_with_discount_incl_tax,
       total_qty, tax_amount, tax_amount_before_discount, shipping_tax_amount, grand_total)
     VALUES ($1, 0, 'EUR', 'new', 'pending', 'pending', 0, 0, 0, 0, 1, 0, 0, 0, 0)
     RETURNING order_id`,
    [unique('order')]
  );
  return order.order_id;
}

async function stock(productId: number): Promise<number | null> {
  const row = await one<{ stock: number | null }>(`SELECT product_stock($1) AS stock`, [productId]);
  return row.stock;
}

// The products of `ids` a storefront list shows
async function listed(ids: number[]): Promise<number[]> {
  const query = select('product.product_id').from('product');
  query
    .innerJoin('product_inventory')
    .on('product_inventory.product_inventory_product_id', '=', 'product.product_id');
  query.where('product.product_id', 'IN', ids);
  onlyListedProducts(query);
  const rows = await query.execute(connection, false);
  return rows.map((r: { product_id: number }) => r.product_id).sort((a: number, b: number) => a - b);
}

function daysFromToday(days: number): string {
  const date = new Date();
  date.setDate(date.getDate() + days);
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;
}

describeDb('stock of a product (#242)', () => {
  beforeAll(async () => {
    await client.query('BEGIN');
    await migrateProductStock(client);

    groupId = (await one(
      `INSERT INTO attribute_group (group_name) VALUES ('Day camp 242') RETURNING attribute_group_id`
    )).attribute_group_id;
    weekId = (await one(
      `INSERT INTO attribute (attribute_code, attribute_name, type, is_required, display_on_frontend, role)
       VALUES ('test_242_week', 'Week', 'select', false, true, 'variant') RETURNING attribute_id`
    )).attribute_id;
    await client.query(
      `INSERT INTO attribute_group_link (attribute_id, group_id) VALUES ($1, $2)`,
      [weekId, groupId]
    );
  });

  afterAll(async () => {
    await client.query('ROLLBACK');
    await client.end();
  });

  // Every test runs in its own savepoint
  beforeEach(async () => {
    await client.query('SAVEPOINT test');
  });
  afterEach(async () => {
    await client.query('ROLLBACK TO SAVEPOINT test');
  });

  it('adds up the seats still free on every variant', async () => {
    const product = await createProduct(true);
    await addVariant(product, { seats: 10, booked: 3 });
    await addVariant(product, { seats: 5 });
    expect(await stock(product)).toBe(12);
  });

  it('has no stock when the product does not manage its stock', async () => {
    const product = await createProduct(false);
    await addVariant(product, { seats: 10 });
    expect(await stock(product)).toBeNull();
  });

  it('counts a full or overbooked variant as 0, not less', async () => {
    const product = await createProduct(true);
    await addVariant(product, { seats: 2, booked: 3 });
    await addVariant(product, { seats: 4 });
    expect(await stock(product)).toBe(4);
  });

  it('leaves out disabled variants', async () => {
    const product = await createProduct(true);
    await addVariant(product, { seats: 10, enabled: false });
    await addVariant(product, { seats: 4 });
    expect(await stock(product)).toBe(4);
  });

  it('leaves out variants whose period has ended', async () => {
    const product = await createProduct(true);
    await addVariant(product, {
      seats: 10,
      week: { text: 'Week 1', startDate: daysFromToday(-14), endDate: daysFromToday(-10) }
    });
    await addVariant(product, {
      seats: 4,
      week: { text: 'Week 2', startDate: daysFromToday(10), endDate: daysFromToday(14) }
    });
    // Still running today: not past yet
    await addVariant(product, {
      seats: 1,
      week: { text: 'Week 3', startDate: daysFromToday(-2), endDate: daysFromToday(0) }
    });
    expect(await stock(product)).toBe(5);
  });

  it('leaves out undated variants of an earlier year', async () => {
    const year = new Date().getFullYear();
    const product = await createProduct(true);
    await addVariant(product, { seats: 10, week: { text: `Week 1 zomer ${year - 1}` } });
    await addVariant(product, { seats: 4, week: { text: `Week 1 zomer ${year}` } });
    expect(await stock(product)).toBe(4);
  });

  it('still counts seats held in a cart as free', async () => {
    const product = await createProduct(true);
    await addVariant(product, { seats: 10, booked: 2, inCart: 3 });
    expect(await stock(product)).toBe(8);
  });

  it('is 0 when the product manages stock but no variant counts', async () => {
    const product = await createProduct(true);
    await addVariant(product, { seats: 10, enabled: false });
    await addVariant(product, { seats: null });
    expect(await stock(product)).toBe(0);
  });

  it('sorts products by stock, with products without stock last', async () => {
    const unmanaged = await createProduct(false);
    await addVariant(unmanaged, { seats: 1 });
    const many = await createProduct(true);
    await addVariant(many, { seats: 9 });
    const few = await createProduct(true);
    await addVariant(few, { seats: 2 });

    const ids = [unmanaged, many, few];
    const query = select('product_id').from('product');
    query.where('product_id', 'IN', ids);
    query.orderBy(PRODUCT_STOCK);
    const rows = await query.execute(connection, false);
    expect(rows.map((r: { product_id: number }) => r.product_id)).toEqual([few, many, unmanaged]);
  });

  it('has the free seats of its default variant left, whether or not it manages stock', async () => {
    const product = await createProduct(false);
    const variant = await addVariant(product, { seats: 20, booked: 5 });
    expect(await getQuantityLeft(client as any, product)).toBe(0);
    await client.query(`UPDATE product_variant SET is_default = true WHERE product_variant_id = $1`, [variant]);
    expect(await getQuantityLeft(client as any, product)).toBe(15);
  });

  // #261: the storefront uses the same stock
  it('is in stock while a variant can still be booked, whether or not it manages stock', async () => {
    const managed = await createProduct(true);
    await addVariant(managed, { seats: 2, booked: 1 });
    const unmanaged = await createProduct(false);
    await addVariant(unmanaged, { seats: 0 });
    expect(await isProductInStock(client as any, managed)).toBe(true);
    expect(await isProductInStock(client as any, unmanaged)).toBe(true);
    expect(await listed([managed, unmanaged])).toEqual([managed, unmanaged]);
  });

  it('is sold out but still listed when every seat is taken', async () => {
    const product = await createProduct(true);
    await addVariant(product, { seats: 2, booked: 2 });
    expect(await isProductInStock(client as any, product)).toBe(false);
    expect(await listed([product])).toEqual([product]);
  });

  it('is sold out when the organiser switched it off, also when it does not manage stock', async () => {
    const managed = await createProduct(true, false);
    await addVariant(managed, { seats: 5 });
    const unmanaged = await createProduct(false, false);
    await addVariant(unmanaged, { seats: 5 });
    expect(await isProductInStock(client as any, managed)).toBe(false);
    expect(await isProductInStock(client as any, unmanaged)).toBe(false);
    expect(await listed([managed, unmanaged])).toEqual([managed, unmanaged]);
  });

  it('is no longer listed when all its variants are past or disabled', async () => {
    const ended = { text: 'Week 1', startDate: daysFromToday(-14), endDate: daysFromToday(-10) };
    const managed = await createProduct(true);
    await addVariant(managed, { seats: 5, week: ended });
    const unmanaged = await createProduct(false);
    await addVariant(unmanaged, { seats: 5, week: ended });
    await addVariant(unmanaged, { seats: 5, enabled: false });
    expect(await isProductInStock(client as any, unmanaged)).toBe(false);
    expect(await listed([managed, unmanaged])).toEqual([]);
  });
});
