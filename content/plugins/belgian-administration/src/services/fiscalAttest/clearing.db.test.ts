import assert from 'node:assert/strict';
import { randomBytes } from 'node:crypto';
import { after, before, describe, it } from 'node:test';

// Clearing national numbers (#251, ADR-0012). Runs against the Postgres in
// .env, inside one transaction that is always rolled back, so the database
// is never changed. Note that the job clears every number without a recent
// camp, so inside the transaction other rows are cleared too.
//
// Opt-in: RUN_DB_TESTS=1 (after `npm run compile`). Skipped otherwise. The
// maintainer runs it.

const RUN = process.env.RUN_DB_TESTS === '1';

// Income year Y = 2087 and a later camp year 2089, far from real data.
const Y = 2087;
const LATER = Y + 2;
// Y is closed from 1 Jan Y+2; numbers are kept with a camp in Y+1 or later.
const BEFORE_LOCK = new Date(`${Y + 1}-12-31T12:00:00Z`);
const AFTER_LOCK = new Date(`${Y + 2}-06-15T12:00:00Z`);
// A year without an exported batch: still cleared once it is closed.
const Y_NOT_EXPORTED = Y - 1;

describe('clearing national numbers (#251)', { skip: !RUN && 'set RUN_DB_TESTS=1 to run' }, () => {
  let client: any;
  let clearNationalNumbers: (db: any, now: Date) => Promise<any>;
  let seal: (value: string) => string | null;
  let sealText: (value: string) => string | null;
  let seq = 0;
  const unique = (prefix: string) => `${prefix}-251-${Date.now()}-${++seq}`;
  const NUMBER = '85073003328';

  const one = async (sql: string, params: unknown[] = []) => (await client.query(sql, params)).rows[0];

  let productId: number;
  const variants = new Map<number, number>();

  async function variantFor(year: number): Promise<number> {
    if (!variants.has(year)) {
      const row = await one(
        `INSERT INTO product_variant (product_id, sku, price, is_default, status)
         VALUES ($1, $2, 100, FALSE, TRUE) RETURNING product_variant_id`,
        [productId, unique('week')]
      );
      // Named by its option (no dates), so the camp year comes from its name
      const attribute = await one(
        `INSERT INTO attribute (attribute_code, attribute_name, type, is_required, display_on_frontend, role)
         VALUES ($1, 'Week', 'select', false, true, 'variant') RETURNING attribute_id`,
        [unique('week').replace(/-/g, '_')]
      );
      const option = await one(
        `INSERT INTO attribute_option (attribute_id, attribute_code, option_text) VALUES ($1, 'week', $2)
         RETURNING attribute_option_id`,
        [attribute.attribute_id, `Week 1 ${year}`]
      );
      await client.query(
        `INSERT INTO variant_attribute_value (variant_id, attribute_id, option_id) VALUES ($1, $2, $3)`,
        [row.product_variant_id, attribute.attribute_id, option.attribute_option_id]
      );
      await client.query(`INSERT INTO inventory_item (variant_id, total_seats) VALUES ($1, 100)`, [
        row.product_variant_id
      ]);
      variants.set(year, row.product_variant_id);
    }
    return variants.get(year)!;
  }

  async function customer(): Promise<number> {
    const row = await one(
      `INSERT INTO customer (email, password, full_name, national_number) VALUES ($1, 'x', 'Parent', $2)
       RETURNING customer_id`,
      [`${unique('parent')}@example.test`, seal(NUMBER)]
    );
    return row.customer_id;
  }

  async function participant(customerId: number): Promise<number> {
    const row = await one(
      `INSERT INTO participant (first_name, last_name, customer_id, national_number)
       VALUES ('Emma', 'Peeters', $1, $2) RETURNING participant_id`,
      [customerId, seal(NUMBER)]
    );
    return row.participant_id;
  }

  /** A registration in a camp year, ordered by this customer. */
  async function registration(participantId: number, customerId: number, year: number): Promise<number> {
    const reg = await one(
      `INSERT INTO registration (registration_participant_id, registration_product_id, product_variant_id)
       VALUES ($1, $2, $3) RETURNING registration_id`,
      [participantId, productId, await variantFor(year)]
    );
    const order = await one(
      `INSERT INTO "order" (order_number, cart_id, currency, status, payment_status, shipment_status,
         sub_total, sub_total_incl_tax, sub_total_with_discount, sub_total_with_discount_incl_tax,
         total_qty, tax_amount, tax_amount_before_discount, shipping_tax_amount, grand_total, customer_id)
       VALUES ($1, 0, 'EUR', 'new', 'paid', 'pending', 100, 100, 100, 100, 1, 0, 0, 0, 100, $2)
       RETURNING order_id`,
      [unique('order'), customerId]
    );
    const item = await one(
      `INSERT INTO order_item (order_item_order_id, product_id, product_variant_id, product_sku, product_name,
         product_price, product_price_incl_tax, qty, final_price, final_price_incl_tax, tax_percent,
         tax_amount, tax_amount_before_discount, discount_amount, sub_total, line_total_with_discount,
         total, line_total_with_discount_incl_tax)
       VALUES ($1, $2, $3, 'camp', 'Camp', 100, 100, 1, 100, 100, 0, 0, 0, 0, 100, 100, 100, 100)
       RETURNING order_item_id`,
      [order.order_id, productId, await variantFor(year)]
    );
    await client.query(
      `INSERT INTO order_item_registration (order_item_id, first_name, last_name, registration_id)
       VALUES ($1, 'Emma', 'Peeters', $2)`,
      [item.order_item_id, reg.registration_id]
    );
    return reg.registration_id;
  }

  async function payerRow(registrationId: number): Promise<number> {
    const row = await one(
      `INSERT INTO fiscal_attest_payer (registration_id, full_name, national_number, address, share_percent, source, status)
       VALUES ($1, 'Other parent', $2, '{}'::jsonb, 50, 'customer', 'active') RETURNING fiscal_attest_payer_id`,
      [registrationId, seal(NUMBER)]
    );
    return row.fiscal_attest_payer_id;
  }

  async function attest(year: number, participantId: number, customerId: number, batchId: number | null) {
    seq += 1;
    const data = {
      key: `k${seq}`,
      incomeYear: year,
      child: { firstName: 'Emma', lastName: 'Peeters', nationalNumber: seal(NUMBER) },
      payer: { fullName: 'Parent', nationalNumber: seal(NUMBER), address: {}, sharePercent: 100 },
      periods: []
    };
    const row = await one(
      `INSERT INTO fiscal_attest (income_year, sequence_number, participant_id, customer_id, batch_id, status,
         change_type, data, total_amount, total_days)
       VALUES ($1, $2, $3, $4, $5, 'final', 'original', $6::jsonb, 100, 5) RETURNING fiscal_attest_id`,
      [year, seq, participantId, customerId, batchId, JSON.stringify(data)]
    );
    return row.fiscal_attest_id;
  }

  async function batch(year: number): Promise<number> {
    const row = await one(
      `INSERT INTO fiscal_attest_batch (income_year, kind, status, xml_file)
       VALUES ($1, 'original', 'accepted', $2) RETURNING fiscal_attest_batch_id`,
      [year, sealText(`<xml>${NUMBER}</xml>`)]
    );
    return row.fiscal_attest_batch_id;
  }

  async function cart(updatedAt: string): Promise<number> {
    const row = await one(
      `INSERT INTO cart (currency, sub_total, sub_total_incl_tax, sub_total_with_discount,
         sub_total_with_discount_incl_tax, total_qty, tax_amount, tax_amount_before_discount,
         shipping_tax_amount, grand_total, payer_national_number, updated_at)
       VALUES ('EUR', 0, 0, 0, 0, 0, 0, 0, 0, 0, $1, $2) RETURNING cart_id`,
      [seal(NUMBER), updatedAt]
    );
    return row.cart_id;
  }

  const numberOf = async (table: string, idColumn: string, id: number, column = 'national_number') =>
    (await one(`SELECT ${column} AS n FROM ${table} WHERE ${idColumn} = $1`, [id])).n;

  const snapshotNumbers = async (attestId: number) => {
    const row = await one(
      `SELECT data #>> '{child,nationalNumber}' AS child, data #>> '{payer,nationalNumber}' AS payer
       FROM fiscal_attest WHERE fiscal_attest_id = $1`,
      [attestId]
    );
    return [row.child, row.payer];
  };

  // Fixture: in Y, one family that stops (gone*), one participant that comes
  // back in LATER (back*), one customer that orders again for another child
  // in LATER (orderingCustomer). Plus a year without an exported batch.
  let goneCustomer: number, goneParticipant: number, goneRegistration: number, gonePayer: number;
  let backCustomer: number, backParticipant: number;
  let orderingCustomer: number, oldChild: number;
  let attestGone: number, attestNotExported: number, batchY: number, payerNotExported: number;
  let oldCart: number, recentCart: number;

  before(async () => {
    const pg = (await import('pg')).default;
    await import('dotenv/config');
    const store = await import('../../lib/nationalNumberStore.js');
    store.configureNationalNumberKeys(
      store.keysFromEnv({ NATIONAL_NUMBER_KEY_CURRENT: 't', NATIONAL_NUMBER_KEY_t: randomBytes(32).toString('base64') })
    );
    seal = (v) => store.sealNationalNumber(v);
    sealText = (v) => store.sealText(v);
    ({ clearNationalNumbers } = await import('./clearing.js'));

    client = new pg.Client({
      host: process.env.DB_HOST,
      port: Number(process.env.DB_PORT) || 5432,
      user: process.env.DB_USER,
      password: process.env.DB_PASSWORD,
      database: process.env.DB_NAME
    });
    await client.connect();
    await client.query('BEGIN');
    await (await import('../../migration/Version-2.2.0.js')).default(client);

    const product = await one(
      `INSERT INTO product (sku, price, type, status, manage_registrations, fiscal_attest_eligible)
       VALUES ($1, 100, 'simple', TRUE, TRUE, TRUE) RETURNING product_id`,
      [unique('camp')]
    );
    productId = product.product_id;
    await client.query(
      `INSERT INTO product_inventory (product_inventory_product_id, qty, manage_stock, stock_availability)
       VALUES ($1, 100, TRUE, TRUE)
       ON CONFLICT (product_inventory_product_id) DO UPDATE SET qty = 100, manage_stock = TRUE`,
      [productId]
    );

    goneCustomer = await customer();
    goneParticipant = await participant(goneCustomer);
    goneRegistration = await registration(goneParticipant, goneCustomer, Y);
    gonePayer = await payerRow(goneRegistration);

    backCustomer = await customer();
    backParticipant = await participant(backCustomer);
    await registration(backParticipant, backCustomer, Y);
    await registration(backParticipant, backCustomer, LATER);

    orderingCustomer = await customer();
    oldChild = await participant(orderingCustomer);
    await registration(oldChild, orderingCustomer, Y);
    const youngerChild = await one(
      `INSERT INTO participant (first_name, last_name) VALUES ('Lien', 'Peeters') RETURNING participant_id`
    );
    // ordered by orderingCustomer, but the child isn't theirs on the participant
    await registration(youngerChild.participant_id, orderingCustomer, LATER);

    batchY = await batch(Y);
    attestGone = await attest(Y, goneParticipant, goneCustomer, batchY);

    const notExportedCustomer = await customer();
    const notExportedChild = await participant(notExportedCustomer);
    const notExportedRegistration = await registration(notExportedChild, notExportedCustomer, Y_NOT_EXPORTED);
    payerNotExported = await payerRow(notExportedRegistration);
    attestNotExported = await attest(Y_NOT_EXPORTED, notExportedChild, notExportedCustomer, null);

    oldCart = await cart(`${Y}-05-01T10:00:00Z`);
    recentCart = await cart(`${Y + 1}-05-01T10:00:00Z`);
  });

  after(async () => {
    if (client) {
      await client.query('ROLLBACK');
      await client.end();
    }
  });

  it('changes nothing of Y before 31 December of Y+1', async () => {
    const result = await clearNationalNumbers(client, BEFORE_LOCK);
    assert.ok(!result.years.some((y: any) => y.year === Y));
    assert.ok(await numberOf('participant', 'participant_id', goneParticipant));
    assert.ok(await numberOf('customer', 'customer_id', goneCustomer));
    assert.ok(await numberOf('fiscal_attest_payer', 'fiscal_attest_payer_id', gonePayer));
    assert.deepEqual((await snapshotNumbers(attestGone)).map(Boolean), [true, true]);
    assert.ok(await numberOf('fiscal_attest_batch', 'fiscal_attest_batch_id', batchY, 'xml_file'));
    assert.ok(await numberOf('cart', 'cart_id', recentCart, 'payer_national_number'));
  });

  it('after 31 December of Y+1, clears the numbers of Y', async () => {
    const result = await clearNationalNumbers(client, AFTER_LOCK);
    const cleared = result.years.find((y: any) => y.year === Y);
    assert.ok(cleared);
    assert.equal(await numberOf('participant', 'participant_id', goneParticipant), null);
    assert.equal(await numberOf('customer', 'customer_id', goneCustomer), null);
    assert.equal(await numberOf('fiscal_attest_payer', 'fiscal_attest_payer_id', gonePayer), null);
    assert.deepEqual(await snapshotNumbers(attestGone), [null, null]);
    assert.equal(await numberOf('fiscal_attest_batch', 'fiscal_attest_batch_id', batchY, 'xml_file'), null);
    const row = await one(`SELECT * FROM fiscal_attest_year_clearing WHERE income_year = $1`, [Y]);
    assert.equal(row.fiches, cleared.fiches);
    assert.ok(row.fiches >= 1 && row.batches >= 1 && row.payer_rows >= 1);
  });

  it('also clears a closed year without an exported batch', async () => {
    assert.equal(await numberOf('fiscal_attest_payer', 'fiscal_attest_payer_id', payerNotExported), null);
    assert.deepEqual(await snapshotNumbers(attestNotExported), [null, null]);
    assert.ok(await one(`SELECT 1 FROM fiscal_attest_year_clearing WHERE income_year = $1`, [Y_NOT_EXPORTED]));
  });

  it('keeps the number of a participant with a registration for a later camp year', async () => {
    assert.ok(await numberOf('participant', 'participant_id', backParticipant));
    assert.ok(await numberOf('customer', 'customer_id', backCustomer));
  });

  it('keeps the number of a customer with an order for a later camp year', async () => {
    assert.ok(await numberOf('customer', 'customer_id', orderingCustomer));
    // their older child has no later camp
    assert.equal(await numberOf('participant', 'participant_id', oldChild), null);
  });

  it('clears the number on a cart left since before Y+1', async () => {
    assert.equal(await numberOf('cart', 'cart_id', oldCart, 'payer_national_number'), null);
    assert.ok(await numberOf('cart', 'cart_id', recentCart, 'payer_national_number'));
  });

  it('writes each clearing to the audit log as system', async () => {
    const rows = (
      await client.query(
        `SELECT participant_id, customer_id, details FROM fiscal_audit_log
         WHERE actor = 'system' AND action = 'automatic_clearing'`
      )
    ).rows;
    assert.ok(rows.some((r: any) => r.participant_id === goneParticipant));
    assert.ok(rows.some((r: any) => r.customer_id === goneCustomer));
    assert.ok(rows.some((r: any) => r.participant_id === oldChild));
    assert.ok(rows.some((r: any) => Number(r.details?.year) === Y));
    assert.ok(!rows.some((r: any) => r.participant_id === backParticipant));
    assert.ok(!rows.some((r: any) => JSON.stringify(r.details).includes(NUMBER)));
  });

  it('changes nothing on a second run', async () => {
    const result = await clearNationalNumbers(client, AFTER_LOCK);
    assert.deepEqual(result, { years: [], participants: 0, customers: 0, carts: 0 });
  });
});
