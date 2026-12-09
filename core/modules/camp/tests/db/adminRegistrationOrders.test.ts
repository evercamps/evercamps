process.env.ALLOW_CONFIG_MUTATIONS = 'true';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, jest } from '@jest/globals';
import type { PoolClient } from '@evershop/postgres-query-builder';
import pg from 'pg';
import 'dotenv/config';

// Admin registrations are orders (#227, ADR-0010). Drives the admin
// registration orders service through its two operations and checks the
// outcome in the database: orders, lines, totals, links, seat holds, payment
// status and transactions, registrations, participant and customer.
//
// Runs against the Postgres in .env, inside one transaction that is always
// rolled back, so the database is never changed. Every query the service and
// the cart make goes through that transaction: the cart's product and variant
// loaders are pointed at it below, settings are mocked.
//
// Opt-in: RUN_DB_TESTS=1. Skipped otherwise (and when the DB can't be reached).

const settings: Record<string, unknown> = {
  memberPricesEnabled: '1',
  participant_checkout_fields: JSON.stringify([
    { code: 'birth_date', label: 'Date of Birth', type: 'date', required: true }
  ])
};
jest.unstable_mockModule('../../../setting/services/setting.js', () => ({
  getSetting: async (name: string, defaultValue: unknown) => (name in settings ? settings[name] : defaultValue),
  refreshSetting: async () => {}
}));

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

const { addFinalProcessor, addProcessor } = await import('../../../../lib/util/registry.js');
const { registerCartBaseFields } = await import('../../../checkout/services/cart/registerCartBaseFields.js');
const { registerCartItemBaseFields } = await import('../../../checkout/services/cart/registerCartItemBaseFields.js');
const { sortFields } = await import('../../../checkout/services/cart/sortFields.js');
const { registerCartPromotionFields } = await import('../../../promotion/services/registerCartPromotionFields.js');
const { registerCartItemPromotionFields } = await import(
  '../../../promotion/services/registerCartItemPromotionFields.js'
);
const { getProductsBaseQuery } = await import('../../../catalog/services/getProductsBaseQuery.js');
const { default: omsBootstrap } = await import('../../../oms/bootstrap.js');
const { loadVariant } = await import('../../services/adminRegistrationOrders/shared.js');
const {
  addRegistrationAsOrder,
  takeRegistrationOff,
  AdminRegistrationOrderError
} = await import('../../services/adminRegistrationOrders/index.js');

// What the app's bootstraps register, with the loaders on the test transaction
omsBootstrap();
addProcessor('cartFields', registerCartBaseFields, 0);
addProcessor('cartFields', registerCartPromotionFields, 0);
addProcessor('cartFields', (fields: any[]) => [
  ...fields,
  ...['customer_id', 'customer_group_id', 'customer_email', 'customer_full_name'].map((key) => ({
    key,
    resolvers: [
      async function resolver(this: any) {
        return this.getTriggeredField() === key ? this.getRequestedValue() : this.getData(key);
      }
    ]
  }))
]);
addProcessor('cartItemFields', registerCartItemBaseFields, 0);
addProcessor('cartItemFields', registerCartItemPromotionFields, 0);
addProcessor('cartItemFields', (fields: any[]) => [
  ...fields,
  { key: 'tax_percent', resolvers: [() => 0], dependencies: ['tax_class_id'] }
]);
addFinalProcessor('cartFields', (fields: any[]) => sortFields(fields));
addFinalProcessor('cartItemFields', (fields: any[]) => sortFields(fields));
addProcessor('cartItemProductLoaderFunction', () => async (id: number) =>
  getProductsBaseQuery().where('product_id', '=', id).load(connection, false)
);
addProcessor('cartItemVariantLoaderFunction', () => async (productId: number, variantId: number | null) => {
  try {
    return await loadVariant(connection, productId, variantId);
  } catch {
    return null;
  }
});

async function one<T = any>(sql: string, params: unknown[] = []): Promise<T> {
  const result = await client.query(sql, params);
  return result.rows[0] as T;
}

async function all<T = any>(sql: string, params: unknown[] = []): Promise<T[]> {
  const result = await client.query(sql, params);
  return result.rows as T[];
}

let seq = 0;
function unique(prefix: string): string {
  seq += 1;
  return `${prefix}-227-${Date.now()}-${seq}`;
}

interface Camp {
  productId: number;
  week1: number; // member price 210, 20 seats
  week2: number; // no member price, 1 seat
  week2Item: number;
}

async function createCamp(): Promise<Camp> {
  const sku = unique('camp');
  const product = await one<{ product_id: number }>(
    `INSERT INTO product (sku, price, type, status, manage_registrations) VALUES ($1, 230, 'simple', TRUE, TRUE)
     RETURNING product_id`,
    [sku]
  );
  await client.query(
    `INSERT INTO product_description (product_description_product_id, name, url_key) VALUES ($1, 'Surfkamp', $2)`,
    [product.product_id, sku]
  );
  await client.query(
    `INSERT INTO product_inventory (product_inventory_product_id, qty, manage_stock, stock_availability)
     VALUES ($1, 100, TRUE, TRUE)
     ON CONFLICT (product_inventory_product_id) DO UPDATE SET qty = 100, manage_stock = TRUE`,
    [product.product_id]
  );
  const variant = async (memberPrice: number | null, seats: number) => {
    const v = await one<{ product_variant_id: number }>(
      `INSERT INTO product_variant (product_id, sku, price, member_price, is_default, status)
       VALUES ($1, $2, 230, $3, FALSE, TRUE) RETURNING product_variant_id`,
      [product.product_id, unique('week'), memberPrice]
    );
    const item = await one<{ inventory_item_id: number }>(
      `INSERT INTO inventory_item (variant_id, total_seats) VALUES ($1, $2) RETURNING inventory_item_id`,
      [v.product_variant_id, seats]
    );
    return [v.product_variant_id, item.inventory_item_id];
  };
  const [week1] = await variant(210, 20);
  const [week2, week2Item] = await variant(null, 1);
  return { productId: product.product_id, week1, week2, week2Item };
}

async function createCustomer(): Promise<{ customerId: number; email: string }> {
  const email = `${unique('parent')}@example.test`;
  const row = await one<{ customer_id: number }>(
    `INSERT INTO customer (email, password, full_name) VALUES ($1, 'x', 'Parent Peeters') RETURNING customer_id`,
    [email]
  );
  return { customerId: row.customer_id, email };
}

async function createParticipant(firstName: string, customerId: number | null): Promise<number> {
  const row = await one<{ participant_id: number }>(
    `INSERT INTO participant (first_name, last_name, customer_id) VALUES ($1, 'Peeters', $2) RETURNING participant_id`,
    [firstName, customerId]
  );
  return row.participant_id;
}

const opts = { connection };

async function orderRow(orderId: number) {
  return one(`SELECT * FROM "order" WHERE order_id = $1`, [orderId]);
}

async function seatsHeld(inventoryItemId: number): Promise<number> {
  const row = await one<{ seats: string }>(
    `SELECT COALESCE(SUM(seats_held), 0) AS seats FROM inventory_reservation WHERE inventory_item_id = $1`,
    [inventoryItemId]
  );
  return Number(row.seats);
}

async function expectRefused(promise: Promise<unknown>, code: string) {
  let caught: unknown;
  try {
    await promise;
  } catch (e) {
    caught = e;
  }
  expect(caught).toBeInstanceOf(AdminRegistrationOrderError);
  expect((caught as InstanceType<typeof AdminRegistrationOrderError>).code).toBe(code);
}

describeDb('admin registration orders (#227)', () => {
  beforeAll(async () => {
    await client.query('BEGIN');
    // The query builder must not release this connection after a query
    (client as any).INTRANSACTION = true;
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

  it('creates a new order for a participant with a customer', async () => {
    const camp = await createCamp();
    const parent = await createCustomer();
    const emma = await createParticipant('Emma', parent.customerId);

    const result = await addRegistrationAsOrder(
      { participantId: emma, productId: camp.productId, variantId: camp.week1, paymentState: 'unpaid' },
      opts
    );

    const order = await orderRow(result.order.orderId);
    expect(order.payment_method).toBe('manual');
    expect(order.payment_status).toBe('pending');
    expect(order.customer_id).toBe(parent.customerId);
    expect(Number(order.grand_total)).toBe(230);
    expect(result.order.lines).toHaveLength(1);
    const registration = await one(
      `SELECT r.registration_participant_id, r.product_variant_id, r.status
       FROM registration r JOIN order_item_registration oir ON oir.registration_id = r.registration_id
       WHERE oir.order_item_id = $1`,
      [result.orderItemId]
    );
    expect(registration.registration_participant_id).toBe(emma);
    expect(registration.product_variant_id).toBe(camp.week1);
    expect(registration.status).toBe('active');
    const hold = await one(`SELECT seats_held FROM inventory_reservation WHERE order_id = $1`, [order.order_id]);
    expect(Number(hold.seats_held)).toBe(1);
    expect(result.warnings).toEqual([]);
  });

  it('pays the order offline with a transaction for the total', async () => {
    const camp = await createCamp();
    const parent = await createCustomer();
    const emma = await createParticipant('Emma', parent.customerId);

    const result = await addRegistrationAsOrder(
      { participantId: emma, productId: camp.productId, variantId: camp.week1, paymentState: 'paid_offline' },
      opts
    );

    const order = await orderRow(result.order.orderId);
    expect(order.payment_status).toBe('paid');
    const tx = await all(`SELECT amount, transaction_type FROM payment_transaction WHERE payment_transaction_order_id = $1`, [
      order.order_id
    ]);
    expect(tx).toHaveLength(1);
    expect(Number(tx[0].amount)).toBe(230);
    expect(tx[0].transaction_type).toBe('offline');
  });

  it("charges the organiser's price, including 0 for a free place", async () => {
    const camp = await createCamp();
    const parent = await createCustomer();
    const emma = await createParticipant('Emma', parent.customerId);
    const lou = await createParticipant('Lou', parent.customerId);

    const discounted = await addRegistrationAsOrder(
      { participantId: emma, productId: camp.productId, variantId: camp.week1, price: 180, paymentState: 'unpaid' },
      opts
    );
    const free = await addRegistrationAsOrder(
      { participantId: lou, productId: camp.productId, variantId: camp.week1, price: 0, paymentState: 'unpaid' },
      opts
    );

    expect(Number((await orderRow(discounted.order.orderId)).grand_total)).toBe(180);
    expect(Number((await orderRow(free.order.orderId)).grand_total)).toBe(0);
    expect(free.order.lines[0].registrationStatus).toBe('active');
  });

  it('gives the member price for a membership number unless the price is overwritten', async () => {
    const camp = await createCamp();
    const parent = await createCustomer();
    const emma = await createParticipant('Emma', parent.customerId);
    const lou = await createParticipant('Lou', parent.customerId);

    const member = await addRegistrationAsOrder(
      {
        participantId: emma,
        productId: camp.productId,
        variantId: camp.week1,
        participantFields: { membership_number: 'WWSV-1' },
        paymentState: 'unpaid'
      },
      opts
    );
    const overwritten = await addRegistrationAsOrder(
      {
        participantId: lou,
        productId: camp.productId,
        variantId: camp.week1,
        participantFields: { membership_number: 'WWSV-2' },
        price: 100,
        paymentState: 'unpaid'
      },
      opts
    );

    expect(Number((await orderRow(member.order.orderId)).grand_total)).toBe(210);
    expect(Number((await orderRow(overwritten.order.orderId)).grand_total)).toBe(100);
  });

  it('never requires a participant field and fills empty participant fields from the answers', async () => {
    const camp = await createCamp();
    const parent = await createCustomer();
    const emma = await createParticipant('Emma', parent.customerId);
    const lou = await createParticipant('Lou', parent.customerId);

    // birth_date is required for parents, not in the admin
    await addRegistrationAsOrder(
      { participantId: emma, productId: camp.productId, variantId: camp.week1, paymentState: 'unpaid' },
      opts
    );
    await addRegistrationAsOrder(
      {
        participantId: lou,
        productId: camp.productId,
        variantId: camp.week1,
        participantFields: { birth_date: '2015-04-01' },
        paymentState: 'unpaid'
      },
      opts
    );
    const row = await one(`SELECT to_char(birth_date, 'YYYY-MM-DD') AS birth_date FROM participant WHERE participant_id = $1`, [lou]);
    expect(row.birth_date).toBe('2015-04-01');
  });

  it('gives a participant without a customer the existing customer chosen', async () => {
    const camp = await createCamp();
    const parent = await createCustomer();
    const emma = await createParticipant('Emma', null);

    const result = await addRegistrationAsOrder(
      {
        participantId: emma,
        productId: camp.productId,
        variantId: camp.week1,
        customer: { type: 'existing', customerId: parent.customerId },
        paymentState: 'unpaid'
      },
      opts
    );

    const participant = await one(`SELECT customer_id FROM participant WHERE participant_id = $1`, [emma]);
    expect(participant.customer_id).toBe(parent.customerId);
    expect((await orderRow(result.order.orderId)).customer_id).toBe(parent.customerId);
  });

  it('creates a customer with only a name and an email and links the participant', async () => {
    const camp = await createCamp();
    const emma = await createParticipant('Emma', null);
    const email = `${unique('new')}@Example.TEST`;

    const result = await addRegistrationAsOrder(
      {
        participantId: emma,
        productId: camp.productId,
        variantId: camp.week1,
        customer: { type: 'new', firstName: 'Ann', lastName: 'Peeters', email: `  ${email} ` },
        paymentState: 'unpaid'
      },
      opts
    );

    const customer = await one(`SELECT customer_id, email, full_name FROM customer WHERE customer_id = $1`, [
      result.customer.customerId
    ]);
    expect(customer.email).toBe(email.toLowerCase());
    expect(customer.full_name).toBe('Ann Peeters');
    const participant = await one(`SELECT customer_id FROM participant WHERE participant_id = $1`, [emma]);
    expect(participant.customer_id).toBe(customer.customer_id);
    const welcome = await all(`SELECT 1 FROM event WHERE name = 'customer_registered' AND (data->>'customer_id')::int = $1`, [
      customer.customer_id
    ]);
    expect(welcome).toHaveLength(0);
  });

  it('refuses a new customer with an email that already has a customer, and writes nothing', async () => {
    const camp = await createCamp();
    const parent = await createCustomer();
    const emma = await createParticipant('Emma', null);
    const ordersBefore = await one<{ n: string }>(`SELECT COUNT(*) AS n FROM "order"`);

    await client.query('SAVEPOINT refused');
    await expectRefused(
      addRegistrationAsOrder(
        {
          participantId: emma,
          productId: camp.productId,
          variantId: camp.week1,
          customer: { type: 'new', firstName: 'Ann', lastName: 'Peeters', email: parent.email.toUpperCase() },
          paymentState: 'unpaid'
        },
        opts
      ),
      'EMAIL_TAKEN'
    );
    // The caller owns the transaction: it rolls back what was written
    await client.query('ROLLBACK TO SAVEPOINT refused');

    const ordersAfter = await one<{ n: string }>(`SELECT COUNT(*) AS n FROM "order"`);
    expect(ordersAfter.n).toBe(ordersBefore.n);
    const participant = await one(`SELECT customer_id FROM participant WHERE participant_id = $1`, [emma]);
    expect(participant.customer_id).toBeNull();
  });

  it('still creates the order and holds the seat for a full variant, with a warning', async () => {
    const camp = await createCamp();
    const parent = await createCustomer();
    const emma = await createParticipant('Emma', parent.customerId);
    const lou = await createParticipant('Lou', parent.customerId);

    await addRegistrationAsOrder(
      { participantId: emma, productId: camp.productId, variantId: camp.week2, paymentState: 'unpaid' },
      opts
    );
    const overbooked = await addRegistrationAsOrder(
      { participantId: lou, productId: camp.productId, variantId: camp.week2, paymentState: 'unpaid' },
      opts
    );

    expect(overbooked.warnings).toEqual(['VARIANT_FULL']);
    expect(await seatsHeld(camp.week2Item)).toBe(2);
  });

  it('refuses a second active registration for the same variant', async () => {
    const camp = await createCamp();
    const parent = await createCustomer();
    const emma = await createParticipant('Emma', parent.customerId);
    const input = { participantId: emma, productId: camp.productId, variantId: camp.week1, paymentState: 'unpaid' as const };

    await addRegistrationAsOrder(input, opts);
    await client.query('SAVEPOINT duplicate');
    await expectRefused(addRegistrationAsOrder(input, opts), 'DUPLICATE_REGISTRATION');
    await client.query('ROLLBACK TO SAVEPOINT duplicate');
  });

  it('adds a line to an open order: totals recalculated, order number kept, activity logged', async () => {
    const camp = await createCamp();
    const parent = await createCustomer();
    const emma = await createParticipant('Emma', parent.customerId);
    const lou = await createParticipant('Lou', parent.customerId);

    const first = await addRegistrationAsOrder(
      { participantId: emma, productId: camp.productId, variantId: camp.week1, paymentState: 'unpaid' },
      opts
    );
    const second = await addRegistrationAsOrder(
      {
        participantId: lou,
        productId: camp.productId,
        variantId: camp.week1,
        price: 200,
        target: { type: 'open', orderId: first.order.orderId },
        paymentState: 'unpaid'
      },
      opts
    );

    expect(second.order.orderId).toBe(first.order.orderId);
    expect(second.order.orderNumber).toBe(first.order.orderNumber);
    expect(second.order.lines).toHaveLength(2);
    const order = await orderRow(first.order.orderId);
    expect(Number(order.grand_total)).toBe(430);
    expect(Number(order.total_qty)).toBe(2);
    expect(order.payment_status).toBe('pending');
    const activities = await all(
      `SELECT comment FROM order_activity WHERE order_activity_order_id = $1 AND comment LIKE 'Registration added%'`,
      [order.order_id]
    );
    expect(activities).toHaveLength(2);
    const event = await one(
      `SELECT data FROM event WHERE name = 'admin_order_registration_added' AND (data->>'order_id')::int = $1`,
      [order.order_id]
    );
    expect(event.data.notify_customer).toBe(true);
  });

  it('refuses to add to a paid order, a storefront order or another customer\'s order', async () => {
    const camp = await createCamp();
    const parent = await createCustomer();
    const other = await createCustomer();
    const emma = await createParticipant('Emma', parent.customerId);
    const lou = await createParticipant('Lou', parent.customerId);
    const otherChild = await createParticipant('Mats', other.customerId);

    const paid = await addRegistrationAsOrder(
      { participantId: emma, productId: camp.productId, variantId: camp.week1, paymentState: 'paid_offline' },
      opts
    );
    const others = await addRegistrationAsOrder(
      { participantId: otherChild, productId: camp.productId, variantId: camp.week1, paymentState: 'unpaid' },
      opts
    );
    const storefront = await addRegistrationAsOrder(
      { participantId: emma, productId: camp.productId, variantId: camp.week2, paymentState: 'unpaid' },
      opts
    );
    // A pending storefront order (e.g. Mollie) is never extended
    await client.query(`UPDATE "order" SET payment_method = 'mollie' WHERE order_id = $1`, [storefront.order.orderId]);

    const addTo = (orderId: number) =>
      addRegistrationAsOrder(
        {
          participantId: lou,
          productId: camp.productId,
          variantId: camp.week1,
          target: { type: 'open', orderId },
          paymentState: 'unpaid'
        },
        opts
      );
    for (const [orderId, code] of [
      [paid.order.orderId, 'ORDER_NOT_OPEN'],
      [storefront.order.orderId, 'ORDER_NOT_OPEN'],
      [others.order.orderId, 'ORDER_OTHER_CUSTOMER']
    ] as const) {
      await client.query('SAVEPOINT refused');
      await expectRefused(addTo(orderId), code);
      await client.query('ROLLBACK TO SAVEPOINT refused');
    }
  });

  it('pays the whole open order when adding to it with Paid offline', async () => {
    const camp = await createCamp();
    const parent = await createCustomer();
    const emma = await createParticipant('Emma', parent.customerId);
    const lou = await createParticipant('Lou', parent.customerId);

    const first = await addRegistrationAsOrder(
      { participantId: emma, productId: camp.productId, variantId: camp.week1, paymentState: 'unpaid' },
      opts
    );
    await addRegistrationAsOrder(
      {
        participantId: lou,
        productId: camp.productId,
        variantId: camp.week1,
        target: { type: 'open', orderId: first.order.orderId },
        paymentState: 'paid_offline'
      },
      opts
    );

    const order = await orderRow(first.order.orderId);
    expect(order.payment_status).toBe('paid');
    const tx = await one(`SELECT amount FROM payment_transaction WHERE payment_transaction_order_id = $1`, [order.order_id]);
    expect(Number(tx.amount)).toBe(460);
  });

  it('takes one registration off an open order with two lines', async () => {
    const camp = await createCamp();
    const parent = await createCustomer();
    const emma = await createParticipant('Emma', parent.customerId);
    const lou = await createParticipant('Lou', parent.customerId);
    const first = await addRegistrationAsOrder(
      { participantId: emma, productId: camp.productId, variantId: camp.week1, paymentState: 'unpaid' },
      opts
    );
    await addRegistrationAsOrder(
      {
        participantId: lou,
        productId: camp.productId,
        variantId: camp.week2,
        target: { type: 'open', orderId: first.order.orderId },
        paymentState: 'unpaid'
      },
      opts
    );
    const louRegistration = await one(
      `SELECT r.uuid, r.registration_id FROM registration r WHERE r.registration_participant_id = $1`,
      [lou]
    );

    const plan = await takeRegistrationOff(louRegistration.uuid, opts);

    expect(plan.mode).toBe('take_off');
    const registration = await one(`SELECT status, canceled_at FROM registration WHERE registration_id = $1`, [
      louRegistration.registration_id
    ]);
    expect(registration.status).toBe('canceled');
    expect(registration.canceled_at).not.toBeNull();
    expect(await seatsHeld(camp.week2Item)).toBe(0);
    const order = await orderRow(first.order.orderId);
    expect(Number(order.grand_total)).toBe(230);
    expect(order.payment_status).toBe('pending');
    expect(order.status).not.toBe('canceled');
    const emmaStatus = await one(`SELECT status FROM registration WHERE registration_participant_id = $1`, [emma]);
    expect(emmaStatus.status).toBe('active');
    const link = await one(`SELECT first_name FROM order_item_registration WHERE registration_id = $1`, [
      louRegistration.registration_id
    ]);
    expect(link.first_name).toBe('Lou');
  });

  it('cancels the whole order when taking a registration off a storefront order', async () => {
    const camp = await createCamp();
    const parent = await createCustomer();
    const emma = await createParticipant('Emma', parent.customerId);
    const result = await addRegistrationAsOrder(
      { participantId: emma, productId: camp.productId, variantId: camp.week1, paymentState: 'unpaid' },
      opts
    );
    await client.query(`UPDATE "order" SET payment_method = 'cod' WHERE order_id = $1`, [result.order.orderId]);
    const registration = await one(`SELECT uuid FROM registration WHERE registration_participant_id = $1`, [emma]);

    const plan = await takeRegistrationOff(registration.uuid, opts);

    expect(plan.mode).toBe('cancel_order');
    const order = await orderRow(result.order.orderId);
    expect(order.status).toBe('canceled');
  });

  it('cancels only the registration on a paid order: the order, its total and payment stay (ADR-0013)', async () => {
    const camp = await createCamp();
    const parent = await createCustomer();
    const emma = await createParticipant('Emma', parent.customerId);
    const result = await addRegistrationAsOrder(
      { participantId: emma, productId: camp.productId, variantId: camp.week2, paymentState: 'paid_offline' },
      opts
    );
    const before = await orderRow(result.order.orderId);
    const registration = await one(
      `SELECT uuid, registration_id FROM registration WHERE registration_participant_id = $1`,
      [emma]
    );

    const { previewTakeRegistrationOff } = await import('../../services/adminRegistrationOrders/index.js');
    const preview = await previewTakeRegistrationOff(registration.uuid, opts);
    expect(preview.mode).toBe('cancel_registration');
    expect(preview.order?.orderNumber).toBe(result.order.orderNumber);
    expect(preview.cancelledRegistrations).toHaveLength(1);

    const plan = await takeRegistrationOff(registration.uuid, opts);

    expect(plan.mode).toBe('cancel_registration');
    const status = await one(`SELECT status FROM registration WHERE uuid = $1`, [registration.uuid]);
    expect(status.status).toBe('canceled');
    expect(await seatsHeld(camp.week2Item)).toBe(0);
    const order = await orderRow(result.order.orderId);
    expect(order.payment_status).toBe('paid');
    expect(order.status).toBe(before.status);
    expect(Number(order.grand_total)).toBe(Number(before.grand_total));
    const refunds = await one(
      `SELECT COUNT(*)::int AS n FROM payment_transaction
       WHERE payment_transaction_order_id = $1 AND payment_action = 'refund'`,
      [result.order.orderId]
    );
    expect(refunds.n).toBe(0);
  });

  it('cancels one registration of a paid order with two, leaving the other active', async () => {
    const camp = await createCamp();
    const parent = await createCustomer();
    const emma = await createParticipant('Emma', parent.customerId);
    const lou = await createParticipant('Lou', parent.customerId);
    const first = await addRegistrationAsOrder(
      { participantId: emma, productId: camp.productId, variantId: camp.week1, paymentState: 'unpaid' },
      opts
    );
    await addRegistrationAsOrder(
      {
        participantId: lou,
        productId: camp.productId,
        variantId: camp.week2,
        target: { type: 'open', orderId: first.order.orderId },
        paymentState: 'paid_offline'
      },
      opts
    );
    const lou1 = await one(`SELECT uuid FROM registration WHERE registration_participant_id = $1`, [lou]);
    const paidTotal = Number((await orderRow(first.order.orderId)).grand_total);

    const plan = await takeRegistrationOff(lou1.uuid, opts);

    expect(plan.mode).toBe('cancel_registration');
    expect(plan.cancelledRegistrations).toHaveLength(1);
    expect(await seatsHeld(camp.week2Item)).toBe(0);
    const emmaStatus = await one(`SELECT status FROM registration WHERE registration_participant_id = $1`, [emma]);
    expect(emmaStatus.status).toBe('active');
    expect(Number((await orderRow(first.order.orderId)).grand_total)).toBe(paidTotal);
  });

  it('records offline refunds: partially refunded, then refunded and closed, never more than the net paid (ADR-0013)', async () => {
    const { recordOfflineRefund, getNetPaid, RefundError } = await import('../../../oms/services/refunds.js');
    const camp = await createCamp();
    const parent = await createCustomer();
    const emma = await createParticipant('Emma', parent.customerId);
    const result = await addRegistrationAsOrder(
      { participantId: emma, productId: camp.productId, variantId: camp.week2, price: 180, paymentState: 'paid_offline' },
      opts
    );
    const orderId = result.order.orderId;
    const registration = await one(`SELECT uuid FROM registration WHERE registration_participant_id = $1`, [emma]);
    await takeRegistrationOff(registration.uuid, opts);

    // Everything but a €20 administrative fee, typed with a decimal comma
    expect(await recordOfflineRefund(orderId, '160,00', 'bank transfer', connection)).toBe(160);
    let order = await orderRow(orderId);
    expect(order.payment_status).toBe('partial_refunded');
    expect(order.status).toBe('completed');
    expect(Number(order.grand_total)).toBe(180);
    expect(await getNetPaid(order, connection)).toBe(20);
    const activity = await one(
      `SELECT comment FROM order_activity WHERE order_activity_order_id = $1 ORDER BY order_activity_id DESC LIMIT 1`,
      [orderId]
    );
    expect(activity.comment).toContain('160.00');

    await client.query('SAVEPOINT too_much');
    await expect(recordOfflineRefund(orderId, '20.01', undefined, connection)).rejects.toBeInstanceOf(RefundError);
    await client.query('ROLLBACK TO SAVEPOINT too_much');

    await recordOfflineRefund(orderId, 20, undefined, connection);
    order = await orderRow(orderId);
    expect(order.payment_status).toBe('refunded');
    expect(order.status).toBe('closed');
    expect(await getNetPaid(order, connection)).toBe(0);
  });

  it('refuses a refund on an unpaid order or of nothing', async () => {
    const { recordOfflineRefund, RefundError } = await import('../../../oms/services/refunds.js');
    const camp = await createCamp();
    const parent = await createCustomer();
    const emma = await createParticipant('Emma', parent.customerId);
    const unpaid = await addRegistrationAsOrder(
      { participantId: emma, productId: camp.productId, variantId: camp.week1, paymentState: 'unpaid' },
      opts
    );
    await client.query('SAVEPOINT refused');
    await expect(recordOfflineRefund(unpaid.order.orderId, 10, undefined, connection)).rejects.toBeInstanceOf(
      RefundError
    );
    await client.query('ROLLBACK TO SAVEPOINT refused');
    await addRegistrationAsOrder(
      {
        participantId: emma,
        productId: camp.productId,
        variantId: camp.week2,
        target: { type: 'open', orderId: unpaid.order.orderId },
        paymentState: 'paid_offline'
      },
      opts
    );
    await client.query('SAVEPOINT refused');
    await expect(recordOfflineRefund(unpaid.order.orderId, '0', undefined, connection)).rejects.toBeInstanceOf(
      RefundError
    );
    await client.query('ROLLBACK TO SAVEPOINT refused');
    expect((await orderRow(unpaid.order.orderId)).payment_status).toBe('paid');
  });

  it('cancels the whole open order when its last registration is taken off', async () => {
    const camp = await createCamp();
    const parent = await createCustomer();
    const emma = await createParticipant('Emma', parent.customerId);
    const result = await addRegistrationAsOrder(
      { participantId: emma, productId: camp.productId, variantId: camp.week1, paymentState: 'unpaid' },
      opts
    );
    const registration = await one(`SELECT uuid FROM registration WHERE registration_participant_id = $1`, [emma]);

    const plan = await takeRegistrationOff(registration.uuid, opts);

    expect(plan.mode).toBe('cancel_order');
    expect((await orderRow(result.order.orderId)).status).toBe('canceled');
  });

  it('deletes a registration without an order, as before', async () => {
    const camp = await createCamp();
    const emma = await createParticipant('Emma', null);
    const registration = await one(
      `INSERT INTO registration (registration_participant_id, registration_product_id, product_variant_id)
       VALUES ($1, $2, $3) RETURNING uuid, registration_id`,
      [emma, camp.productId, camp.week1]
    );

    const plan = await takeRegistrationOff(registration.uuid, opts);

    expect(plan.mode).toBe('delete');
    const rows = await all(`SELECT 1 FROM registration WHERE registration_id = $1`, [registration.registration_id]);
    expect(rows).toHaveLength(0);
  });

  it('emits order_placed with the notify flag for an admin order', async () => {
    const camp = await createCamp();
    const parent = await createCustomer();
    const emma = await createParticipant('Emma', parent.customerId);

    const result = await addRegistrationAsOrder(
      {
        participantId: emma,
        productId: camp.productId,
        variantId: camp.week1,
        paymentState: 'unpaid',
        notifyCustomer: false
      },
      opts
    );

    const event = await one(
      `SELECT data FROM event WHERE name = 'order_placed' AND (data->>'order_id')::int = $1`,
      [result.order.orderId]
    );
    expect(event.data.created_by_admin).toBe(true);
    expect(event.data.notify_customer).toBe(false);
  });
});
