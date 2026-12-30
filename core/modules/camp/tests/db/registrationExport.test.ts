process.env.ALLOW_CONFIG_MUTATIONS = 'true';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, jest } from '@jest/globals';
import migrateRegistrationFields from '../../migration/Version-1.0.9.js';
import type { PoolClient } from '@evershop/postgres-query-builder';
import pg from 'pg';
import 'dotenv/config';

// The registrations export (#228). Drives the registration export service
// through its two operations and checks what comes out: offered columns,
// headings, rows, cell values and refusals.
//
// Runs against the Postgres in .env, inside one transaction that is always
// rolled back, so the database is never changed. Every query the service
// makes goes through that transaction; settings are mocked. A sensitive
// field is registered through the `participantFields` value processor, as a
// plugin would.
//
// Opt-in: RUN_DB_TESTS=1. Skipped otherwise (and when the DB can't be reached).

const settings: Record<string, unknown> = {
  memberPricesEnabled: '1',
  participant_fields: JSON.stringify([
    { code: 'birth_date', state: 'required', label: 'Geboortedatum', position: 0 },
    // Organiser field switched to Not asked: still exported
    { code: 'allergies_228', state: 'not_asked', label: 'Allergieën', position: 1 }
  ]),
  registration_fields: JSON.stringify([
    { code: 'allergies_228_2', state: 'optional', label: 'Allergieën', position: 0 },
    { code: 'arrival_228', state: 'optional', position: 1 }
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

const { addProcessor } = await import('../../../../lib/util/registry.js');
const { default: campBootstrap } = await import('../../bootstrap.js');
const { default: omsBootstrap } = await import('../../../oms/bootstrap.js');
const { getExportableColumns, getExportRows, RegistrationExportError } = await import(
  '../../services/registrationExport/index.js'
);

// What the app's bootstraps register: the registrations grid's filters and
// the order payment statuses. Plus a plugin's sensitive field.
campBootstrap();
omsBootstrap();
addProcessor('participantFields', (fields: any[]) => [
  ...fields,
  { code: 'secret_228', label: 'Secret number', type: 'text', sensitive: true }
]);

async function one<T = any>(sql: string, params: unknown[] = []): Promise<T> {
  const result = await client.query(sql, params);
  return result.rows[0] as T;
}

let seq = 0;
function unique(prefix: string): string {
  seq += 1;
  return `${prefix}-228-${Date.now()}-${seq}`;
}

interface Camp {
  productId: number;
  productUuid: string;
  name: string;
  week1: number;
  week1Uuid: string;
  week2: number;
}

async function createCamp(): Promise<Camp> {
  const sku = unique('camp');
  const name = unique('Surfkamp');
  const product = await one<{ product_id: number; uuid: string }>(
    `INSERT INTO product (sku, price, type, status, manage_registrations) VALUES ($1, 230, 'simple', TRUE, TRUE)
     RETURNING product_id, uuid`,
    [sku]
  );
  await client.query(
    `INSERT INTO product_description (product_description_product_id, name, url_key) VALUES ($1, $2, $3)`,
    [product.product_id, name, sku]
  );
  // A variant is named by its options (GLOSSARY "Variant")
  const attribute = await one<{ attribute_id: number }>(
    `INSERT INTO attribute (attribute_code, attribute_name, type, is_required, display_on_frontend, role)
     VALUES ($1, 'Week', 'select', false, true, 'variant') RETURNING attribute_id`,
    [unique('week').replace(/-/g, '_')]
  );
  const variant = async (optionText: string) => {
    const created = await one<{ product_variant_id: number; uuid: string }>(
      `INSERT INTO product_variant (product_id, sku, price, is_default, status)
       VALUES ($1, $2, 230, FALSE, TRUE) RETURNING product_variant_id, uuid`,
      [product.product_id, unique('week')]
    );
    const option = await one<{ attribute_option_id: number }>(
      `INSERT INTO attribute_option (attribute_id, attribute_code, option_text) VALUES ($1, 'week', $2)
       RETURNING attribute_option_id`,
      [attribute.attribute_id, optionText]
    );
    await client.query(
      `INSERT INTO variant_attribute_value (variant_id, attribute_id, option_id) VALUES ($1, $2, $3)`,
      [created.product_variant_id, attribute.attribute_id, option.attribute_option_id]
    );
    return created;
  };
  const week1 = await variant('Week 1');
  const week2 = await variant('Week 2');
  return {
    productId: product.product_id,
    productUuid: product.uuid,
    name,
    week1: week1.product_variant_id,
    week1Uuid: week1.uuid,
    week2: week2.product_variant_id
  };
}

async function createCustomer(fullName: string): Promise<{ customerId: number; email: string }> {
  const email = `${unique('parent')}@example.test`;
  const row = await one<{ customer_id: number }>(
    `INSERT INTO customer (email, password, full_name) VALUES ($1, 'x', $2) RETURNING customer_id`,
    [email, fullName]
  );
  return { customerId: row.customer_id, email };
}

async function addAddress(
  customerId: number,
  isDefault: boolean,
  values: { telephone: string; address1: string; postcode: string; city: string; country: string }
): Promise<void> {
  await client.query(
    `INSERT INTO customer_address (customer_id, full_name, telephone, address_1, postcode, city, country, is_default)
     VALUES ($1, 'Parent', $2, $3, $4, $5, $6, $7)`,
    [customerId, values.telephone, values.address1, values.postcode, values.city, values.country, isDefault]
  );
}

async function createParticipant(
  firstName: string,
  customerId: number | null,
  values: { birthDate?: string; membershipNumber?: string; answers?: Record<string, string> } = {}
): Promise<number> {
  const row = await one<{ participant_id: number }>(
    `INSERT INTO participant (first_name, last_name, customer_id, birth_date, membership_number, field_answers)
     VALUES ($1, 'Peeters', $2, $3, $4, $5::jsonb) RETURNING participant_id`,
    [
      firstName,
      customerId,
      values.birthDate ?? null,
      values.membershipNumber ?? null,
      JSON.stringify(values.answers ?? {})
    ]
  );
  return row.participant_id;
}

async function createRegistration(
  participantId: number,
  camp: Camp,
  variantId: number,
  status: 'active' | 'canceled' = 'active'
): Promise<number> {
  const row = await one<{ registration_id: number }>(
    `INSERT INTO registration (registration_participant_id, registration_product_id, product_variant_id, status)
     VALUES ($1, $2, $3, $4) RETURNING registration_id`,
    [participantId, camp.productId, variantId, status]
  );
  return row.registration_id;
}

/** An order with one line holding this registration, as orderCreator writes it. */
async function addOrder(
  registrationId: number,
  camp: Camp,
  variantId: number,
  paymentStatus: string,
  price: number,
  extraData: Record<string, unknown>
): Promise<string> {
  const orderNumber = unique('order');
  const order = await one<{ order_id: number }>(
    `INSERT INTO "order" (order_number, cart_id, currency, status, payment_status, shipment_status,
       sub_total, sub_total_incl_tax, sub_total_with_discount, sub_total_with_discount_incl_tax,
       total_qty, tax_amount, tax_amount_before_discount, shipping_tax_amount, grand_total)
     VALUES ($1, 0, 'EUR', 'new', $2, 'pending', $3, $3, $3, $3, 1, 0, 0, 0, $3)
     RETURNING order_id`,
    [orderNumber, paymentStatus, price]
  );
  const item = await one<{ order_item_id: number }>(
    `INSERT INTO order_item (order_item_order_id, product_id, product_variant_id, product_sku, product_name,
       product_price, product_price_incl_tax, qty, final_price, final_price_incl_tax, tax_percent,
       tax_amount, tax_amount_before_discount, discount_amount, sub_total, line_total_with_discount,
       total, line_total_with_discount_incl_tax)
     VALUES ($1, $2, $3, 'camp', 'Camp', 230, 230, 1, $4, $4, 0, 0, 0, 0, $4, $4, $4, $4)
     RETURNING order_item_id`,
    [order.order_id, camp.productId, variantId, price]
  );
  await client.query(
    `INSERT INTO order_item_registration (order_item_id, first_name, last_name, registration_id, extra_data)
     VALUES ($1, 'Emma', 'Peeters', $2, $3::json)`,
    [item.order_item_id, registrationId, JSON.stringify(extraData)]
  );
  return orderNumber;
}

const byProduct = (camp: Camp) => [{ key: 'product_uuid', operation: 'eq', value: camp.productUuid }];

async function expectRefused(promise: Promise<unknown>) {
  let caught: unknown;
  try {
    await promise;
  } catch (e) {
    caught = e;
  }
  expect(caught).toBeInstanceOf(RegistrationExportError);
}

describeDb('registrations export (#228)', () => {
  beforeAll(async () => {
    await client.query('BEGIN');
    // The query builder must not release this connection after a query
    (client as any).INTRANSACTION = true;
    // An organiser field (switched to Not asked in the mocked settings)
    await client.query(
      `INSERT INTO participant_field (code, label, type) VALUES ('allergies_228', 'Allergies', 'long_text')
       ON CONFLICT (code) DO NOTHING`
    );
    // Registration fields, one with the same label as a participant field
    await migrateRegistrationFields(client);
    await client.query(
      `INSERT INTO participant_field (code, label, type, subject)
       VALUES ('allergies_228_2', 'Allergies', 'long_text', 'registration'), ('arrival_228', 'Arrival', 'date', 'registration')
       ON CONFLICT (code) DO NOTHING`
    );
  });

  afterAll(async () => {
    await client.query('ROLLBACK');
    await client.end();
  });

  beforeEach(async () => {
    settings.memberPricesEnabled = '1';
    await client.query('SAVEPOINT test');
  });

  afterEach(async () => {
    await client.query('ROLLBACK TO SAVEPOINT test');
  });

  describe('exportable columns', () => {
    it('leaves a sensitive field out and offers a Not asked field with its label', async () => {
      const { columns } = await getExportableColumns(connection);
      const keys = columns.map((c) => c.key);
      expect(keys).not.toContain('field.secret_228');
      expect(columns.find((c) => c.key === 'field.allergies_228')).toEqual({
        key: 'field.allergies_228',
        heading: 'Allergieën',
        group: 'participant_fields'
      });
      expect(columns.find((c) => c.key === 'field.birth_date')?.heading).toBe('Geboortedatum');
    });

    it('offers the membership number only while member prices are on', async () => {
      const on = await getExportableColumns(connection);
      expect(on.columns.map((c) => c.key)).toContain('field.membership_number');
      expect(on.defaultKeys).toContain('field.membership_number');

      settings.memberPricesEnabled = '0';
      const off = await getExportableColumns(connection);
      expect(off.columns.map((c) => c.key)).not.toContain('field.membership_number');
      expect(off.defaultKeys).toEqual([
        'registration.id',
        'participant.first_name',
        'participant.last_name',
        'registration.product',
        'registration.variant'
      ]);
    });

    it('offers no checkout field', async () => {
      const { columns } = await getExportableColumns(connection);
      expect(columns.some((c) => c.key.includes('payer') || c.key.includes('national_number'))).toBe(false);
      expect(columns.map((c) => c.group).filter((g, i, all) => all.indexOf(g) === i)).toEqual([
        'registration',
        'participant',
        'participant_fields',
        'registration_fields',
        'customer',
        'order'
      ]);
    });
  });

  describe('rows', () => {
    it('gives one row per active registration and leaves cancelled ones out', async () => {
      const camp = await createCamp();
      const emma = await createParticipant('Emma', null);
      const week1 = await createRegistration(emma, camp, camp.week1);
      const week2 = await createRegistration(emma, camp, camp.week2);
      await createRegistration(emma, camp, camp.week2, 'canceled');

      const result = await getExportRows(connection, {
        keys: ['registration.id', 'registration.variant'],
        filters: byProduct(camp)
      });
      expect(result.headings).toEqual(['ID', 'Variant']);
      // Newest first, as the grid shows them
      expect(result.rows).toEqual([
        [week2, 'Week 2'],
        [week1, 'Week 1']
      ]);
    });

    it('respects the product, variant, keyword and name filters', async () => {
      const camp = await createCamp();
      const other = await createCamp();
      const lucasName = unique('Lucas');
      const emma = await createParticipant(unique('Emma'), null);
      const lucas = await createParticipant(lucasName, null);
      const emmaWeek1 = await createRegistration(emma, camp, camp.week1);
      const lucasWeek2 = await createRegistration(lucas, camp, camp.week2);
      await createRegistration(emma, other, other.week1);

      const ids = async (filters: { key: string; operation: string; value: string }[]) =>
        (await getExportRows(connection, { keys: ['registration.id'], filters })).rows.map((row) => row[0]);

      expect(await ids(byProduct(camp))).toEqual([lucasWeek2, emmaWeek1]);
      expect(await ids([...byProduct(camp), { key: 'variant_uuid', operation: 'eq', value: camp.week1Uuid }])).toEqual(
        [emmaWeek1]
      );
      expect(await ids([{ key: 'keyword', operation: 'eq', value: camp.name }])).toEqual([lucasWeek2, emmaWeek1]);
      expect(await ids([...byProduct(camp), { key: 'name', operation: 'like', value: lucasName }])).toEqual([
        lucasWeek2
      ]);
    });

    it('limits the rows to a list of registrations, still without cancelled ones', async () => {
      const camp = await createCamp();
      const emma = await createParticipant('Emma', null);
      const week1 = await createRegistration(emma, camp, camp.week1);
      await createRegistration(emma, camp, camp.week2);
      const cancelled = await createRegistration(emma, camp, camp.week2, 'canceled');

      const result = await getExportRows(connection, {
        keys: ['registration.id'],
        // Ignored when registrations are given
        filters: [{ key: 'keyword', operation: 'eq', value: 'no camp is called this' }],
        registrationIds: [week1, cancelled]
      });
      expect(result.rows).toEqual([[week1]]);
    });

    it('takes participant field values from the participant, never the registration copy', async () => {
      const camp = await createCamp();
      const emma = await createParticipant('Emma', null, {
        birthDate: '2016-04-01',
        membershipNumber: 'WWSV-1',
        answers: { allergies_228: 'Nuts', secret_228: '123' }
      });
      const lucas = await createParticipant('Lucas', null);
      const emmaReg = await createRegistration(emma, camp, camp.week1);
      await addOrder(emmaReg, camp, camp.week1, 'pending', 230, {
        allergies_228: 'Gluten',
        birth_date: '2015-01-01'
      });
      await createRegistration(lucas, camp, camp.week1);

      const result = await getExportRows(connection, {
        keys: ['participant.first_name', 'field.birth_date', 'field.allergies_228', 'field.membership_number'],
        filters: byProduct(camp)
      });
      expect(result.headings).toEqual(['First name', 'Geboortedatum', 'Allergieën', 'Membership number (members only)']);
      expect(result.rows).toEqual([
        ['Lucas', null, null, null],
        ['Emma', '01-04-2016', 'Nuts', 'WWSV-1']
      ]);
    });

    it("takes registration field values from each registration, never the order line's copy", async () => {
      const camp = await createCamp();
      const emma = await createParticipant('Emma', null, { answers: { allergies_228: 'Nuts' } });
      const week1 = await createRegistration(emma, camp, camp.week1);
      const week2 = await createRegistration(emma, camp, camp.week2);
      await client.query(`UPDATE registration SET field_answers = $2::jsonb WHERE registration_id = $1`, [
        week1,
        JSON.stringify({ allergies_228_2: 'Brings own lunch', arrival_228: '2027-07-05' })
      ]);
      await addOrder(week2, camp, camp.week2, 'pending', 230, { allergies_228_2: 'As entered' });

      const result = await getExportRows(connection, {
        keys: ['registration.id', 'field.allergies_228', 'registration_field.allergies_228_2', 'registration_field.arrival_228'],
        filters: byProduct(camp)
      });
      expect(result.headings).toEqual(['ID', 'Allergieën', 'Allergieën (registration)', 'Arrival']);
      expect(result.rows).toEqual([
        [week2, 'Nuts', null, null],
        [week1, 'Nuts', 'Brings own lunch', '05-07-2027']
      ]);
    });

    it('takes customer details from the customer and its default address; no customer gives empty cells', async () => {
      const camp = await createCamp();
      const { customerId, email } = await createCustomer('An Van Peeters');
      await addAddress(customerId, false, {
        telephone: '0499 00 00 00',
        address1: 'Oude straat 1',
        postcode: '9000',
        city: 'Gent',
        country: 'BE'
      });
      await addAddress(customerId, true, {
        telephone: '0470 12 34 56',
        address1: 'Kerkstraat 12',
        postcode: '8400',
        city: 'Oostende',
        country: 'BE'
      });
      const emma = await createParticipant('Emma', customerId);
      const lucas = await createParticipant('Lucas', null);
      await createRegistration(emma, camp, camp.week1);
      await createRegistration(lucas, camp, camp.week1);

      const result = await getExportRows(connection, {
        keys: [
          'customer.first_name',
          'customer.last_name',
          'customer.email',
          'customer.phone',
          'customer.street',
          'customer.postcode',
          'customer.city',
          'customer.country'
        ],
        filters: byProduct(camp)
      });
      expect(result.rows).toEqual([
        [null, null, null, null, null, null, null, null],
        ['An', 'Van Peeters', email, '0470 12 34 56', 'Kerkstraat 12', '8400', 'Oostende', 'Belgium']
      ]);
    });

    it("takes order number, line price and payment status from the registration's order", async () => {
      const camp = await createCamp();
      const emma = await createParticipant('Emma', null);
      const lucas = await createParticipant('Lucas', null);
      const emmaReg = await createRegistration(emma, camp, camp.week1);
      const orderNumber = await addOrder(emmaReg, camp, camp.week1, 'paid', 195, {});
      // Registered before ADR-0010: no order
      await createRegistration(lucas, camp, camp.week1);

      const result = await getExportRows(connection, {
        keys: ['participant.first_name', 'order.number', 'order.line_price', 'order.payment_status'],
        filters: byProduct(camp)
      });
      expect(result.rows[0]).toEqual(['Lucas', null, null, null]);
      expect(result.rows[1].slice(0, 3)).toEqual(['Emma', orderNumber, 195]);
      expect(String(result.rows[1][3])).toMatch(/^paid$/i);
    });

    it('returns the columns in export order, whatever order the keys were asked in', async () => {
      const camp = await createCamp();
      const emma = await createParticipant('Emma', null);
      const reg = await createRegistration(emma, camp, camp.week1);

      const result = await getExportRows(connection, {
        keys: ['order.number', 'participant.last_name', 'field.birth_date', 'registration.id', 'registration.product'],
        filters: byProduct(camp)
      });
      expect(result.columns.map((c) => c.key)).toEqual([
        'registration.id',
        'registration.product',
        'participant.last_name',
        'field.birth_date',
        'order.number'
      ]);
      expect(result.rows).toEqual([[reg, camp.name, 'Peeters', null, null]]);
    });

    it('refuses a sensitive field, a checkout field and an unknown key', async () => {
      const camp = await createCamp();
      const filters = byProduct(camp);
      await expectRefused(getExportRows(connection, { keys: ['registration.id', 'field.secret_228'], filters }));
      await expectRefused(getExportRows(connection, { keys: ['field.payer_national_number'], filters }));
      await expectRefused(getExportRows(connection, { keys: ['customer.password'], filters }));
      settings.memberPricesEnabled = '0';
      await expectRefused(getExportRows(connection, { keys: ['field.membership_number'], filters }));
    });
  });
});
