import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from '@jest/globals';
import pg from 'pg';
import 'dotenv/config';
import migrateParticipantCustomerEmail from '../../migration/Version-1.0.7.js';
import {
  findCustomerParticipant,
  linkParticipantToCustomer,
  normalizeCustomerEmail,
  resolveParticipantCustomer
} from '../../services/participant/customerParticipant.js';

// A participant belongs to one customer (#216): matched by the customer's
// email (with or without an account) and, within it, by first + last name.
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
  return `family-216-${Date.now()}-${seq}@example.test`;
}

async function createAccount(email: string): Promise<number> {
  const { rows } = await client.query(
    `INSERT INTO customer (email, password, full_name) VALUES ($1, 'x', 'Test') RETURNING customer_id`,
    [email]
  );
  return rows[0].customer_id;
}

async function createParticipant(
  firstName: string,
  lastName: string,
  customerId: number | null,
  customerEmail: string | null
): Promise<number> {
  const { rows } = await client.query(
    `INSERT INTO participant (first_name, last_name, customer_id, customer_email)
     VALUES ($1, $2, $3, $4) RETURNING participant_id`,
    [firstName, lastName, customerId, customerEmail]
  );
  return rows[0].participant_id;
}

describe('normalizeCustomerEmail', () => {
  it('trims and lower-cases, and treats empty as no email', () => {
    expect(normalizeCustomerEmail('  Parent@Example.TEST ')).toBe('parent@example.test');
    expect(normalizeCustomerEmail('   ')).toBeNull();
    expect(normalizeCustomerEmail(null)).toBeNull();
  });
});

describeDb('participant per customer (#216)', () => {
  beforeAll(async () => {
    await client.query('BEGIN');
    await migrateParticipantCustomerEmail(client);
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

  it('finds the same name within a guest customer, ignoring case and whitespace', async () => {
    const email = uniqueEmail();
    const id = await createParticipant('Emma', 'Van  Peeters', null, email);
    const customer = await resolveParticipantCustomer(client, { email: `  ${email.toUpperCase()} ` });

    expect(await findCustomerParticipant(client, customer, ' emma ', 'van peeters')).toBe(id);
    expect(await findCustomerParticipant(client, customer, 'Lucas', 'Van Peeters')).toBeNull();
  });

  it("doesn't share a participant between two customers with the same child", async () => {
    await createParticipant('Emma', 'Peeters', null, uniqueEmail());
    const other = await resolveParticipantCustomer(client, { email: uniqueEmail() });

    expect(await findCustomerParticipant(client, other, 'Emma', 'Peeters')).toBeNull();
  });

  it("treats a guest with an account's email as that account", async () => {
    const email = uniqueEmail();
    const customerId = await createAccount(email);
    const id = await createParticipant('Emma', 'Peeters', customerId, null);

    const guest = await resolveParticipantCustomer(client, { email: email.toUpperCase() });
    expect(guest.customerId).toBe(customerId);
    expect(await findCustomerParticipant(client, guest, 'Emma', 'Peeters')).toBe(id);
  });

  it('finds an earlier guest participant once the email has an account', async () => {
    const email = uniqueEmail();
    const id = await createParticipant('Emma', 'Peeters', null, email);
    const customerId = await createAccount(email);

    const account = await resolveParticipantCustomer(client, { customerId });
    expect(account.email).toBe(email);
    expect(await findCustomerParticipant(client, account, 'Emma', 'Peeters')).toBe(id);

    await linkParticipantToCustomer(client, id, account);
    const { rows } = await client.query(`SELECT customer_id FROM participant WHERE participant_id = $1`, [id]);
    expect(rows[0].customer_id).toBe(customerId);
  });

  it('without a customer, only matches participants without a customer', async () => {
    await createParticipant('Emma', 'Peeters', null, uniqueEmail());
    const none = await resolveParticipantCustomer(client, {});
    expect(await findCustomerParticipant(client, none, 'Emma', 'Peeters')).toBeNull();

    const loose = await createParticipant('Emma', 'Peeters', null, null);
    expect(await findCustomerParticipant(client, none, 'Emma', 'Peeters')).toBe(loose);
  });
});
