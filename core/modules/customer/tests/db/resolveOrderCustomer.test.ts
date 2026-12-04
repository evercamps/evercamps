import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from '@jest/globals';
import pg from 'pg';
import 'dotenv/config';
import {
  OrderCustomerAddress,
  resolveOrderCustomer
} from '../../services/customer/resolveOrderCustomer.js';

// Every order has a customer (#222, ADR 0007): the logged-in customer, the
// customer with the cart's email, or a new one created silently; the billing
// address, with its phone number, is saved to that customer.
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

let seq = 0;
function uniqueEmail(): string {
  seq += 1;
  return `family-222-${Date.now()}-${seq}@example.test`;
}

function billingAddress(overrides: Partial<OrderCustomerAddress> = {}): OrderCustomerAddress {
  return {
    full_name: 'An Peeters',
    telephone: '0470 11 22 33',
    address_1: 'Kerkstraat 1',
    postcode: '9000',
    city: 'Gent',
    province: null,
    country: 'BE',
    ...overrides
  };
}

async function createCustomer(email: string): Promise<number> {
  const { rows } = await client.query(
    `INSERT INTO customer (email, password, full_name) VALUES ($1, 'x', 'Test') RETURNING customer_id`,
    [email]
  );
  return rows[0].customer_id;
}

async function addressesOf(customerId: number): Promise<any[]> {
  const { rows } = await client.query(
    `SELECT * FROM customer_address WHERE customer_id = $1 ORDER BY customer_address_id`,
    [customerId]
  );
  return rows;
}

describeDb('resolve the order\'s customer (#222)', () => {
  beforeAll(async () => {
    await client.query('BEGIN');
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

  it('returns the logged-in customer and saves the address to it', async () => {
    const email = uniqueEmail();
    const customerId = await createCustomer(email);

    const customer = await resolveOrderCustomer(client, {
      customerId,
      email: uniqueEmail(),
      address: billingAddress()
    });

    expect(customer).toEqual({ customerId, email });
    const addresses = await addressesOf(customerId);
    expect(addresses).toHaveLength(1);
    expect(addresses[0]).toMatchObject({
      full_name: 'An Peeters',
      telephone: '0470 11 22 33',
      address_1: 'Kerkstraat 1',
      postcode: '9000',
      city: 'Gent',
      country: 'BE'
    });
  });

  it('finds an existing customer by email, ignoring case and surrounding spaces', async () => {
    const email = uniqueEmail();
    const customerId = await createCustomer(email);

    const customer = await resolveOrderCustomer(client, {
      email: `  ${email.toUpperCase()} `,
      address: billingAddress()
    });

    expect(customer).toEqual({ customerId, email });
  });

  it('creates a customer for an unknown email, without a welcome email', async () => {
    const email = uniqueEmail();

    const customer = await resolveOrderCustomer(client, {
      email: ` ${email.toUpperCase()}`,
      address: billingAddress({ full_name: 'Jan Janssens' })
    });

    const { rows } = await client.query(
      `SELECT email, full_name, password FROM customer WHERE customer_id = $1`,
      [customer.customerId]
    );
    expect(customer.email).toBe(email);
    expect(rows[0].email).toBe(email);
    expect(rows[0].full_name).toBe('Jan Janssens');
    expect(rows[0].password).toBeTruthy();

    const events = await client.query(
      `SELECT 1 FROM event WHERE name = 'customer_registered' AND data ->> 'email' = $1`,
      [email]
    );
    expect(events.rows).toHaveLength(0);
  });

  it('keeps one copy of the same address, with the newer phone number', async () => {
    const email = uniqueEmail();
    const first = await resolveOrderCustomer(client, { email, address: billingAddress() });
    await resolveOrderCustomer(client, {
      email,
      address: billingAddress({ telephone: '0499 99 99 99' })
    });

    const addresses = await addressesOf(first.customerId);
    expect(addresses).toHaveLength(1);
    expect(addresses[0].telephone).toBe('0499 99 99 99');
  });

  it('adds a different address as a second one', async () => {
    const email = uniqueEmail();
    const customer = await resolveOrderCustomer(client, { email, address: billingAddress() });
    await resolveOrderCustomer(client, {
      email,
      address: billingAddress({ address_1: 'Dorpsplein 5', postcode: '9050', city: 'Gentbrugge' })
    });

    const addresses = await addressesOf(customer.customerId);
    expect(addresses.map((a) => a.address_1)).toEqual(['Kerkstraat 1', 'Dorpsplein 5']);
  });

  it('makes the first address the default; a later one does not take it over', async () => {
    const email = uniqueEmail();
    const customer = await resolveOrderCustomer(client, { email, address: billingAddress() });
    await resolveOrderCustomer(client, {
      email,
      address: billingAddress({ address_1: 'Dorpsplein 5' })
    });

    const addresses = await addressesOf(customer.customerId);
    expect(addresses.map((a) => a.is_default)).toEqual([true, false]);
  });

  it('gives the same customer for two resolutions of the same new email', async () => {
    const email = uniqueEmail();
    const first = await resolveOrderCustomer(client, { email, address: billingAddress() });
    const second = await resolveOrderCustomer(client, { email: email.toUpperCase(), address: billingAddress() });

    expect(second.customerId).toBe(first.customerId);
    const { rows } = await client.query(
      `SELECT count(*)::int AS n FROM customer WHERE lower(btrim(email)) = $1`,
      [email]
    );
    expect(rows[0].n).toBe(1);
  });
});
