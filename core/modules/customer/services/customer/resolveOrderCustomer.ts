import { randomBytes } from 'crypto';
import type { PoolClient } from '@evershop/postgres-query-builder';
import { hashPassword } from '../../../../lib/util/passwordHelper.js';
import { normalizeCustomerEmail } from '../../../camp/services/participant/customerParticipant.js';

// Every order belongs to a customer (GLOSSARY: Customer, Account; ADR 0007,
// #222). The logged-in customer, otherwise the customer with the cart's email
// (trimmed, case-insensitive), otherwise a new one created on the spot with a
// random password and no customer_registered event (no welcome email). The
// billing address, with its phone number, is saved to the customer's
// addresses. Runs on the order's connection, inside its transaction.

export interface OrderCustomerAddress {
  full_name?: string | null;
  telephone?: string | null;
  address_1?: string | null;
  address_2?: string | null;
  postcode?: string | null;
  city?: string | null;
  province?: string | null;
  country?: string | null;
}

export interface OrderCustomer {
  customerId: number;
  email: string;
}

interface Queryable {
  query: (sql: string, params?: unknown[]) => Promise<{ rows: any[] }>;
}

function db(connection: PoolClient | Queryable): Queryable {
  return connection as unknown as Queryable;
}

function clean(value: unknown): string | null {
  if (value === undefined || value === null) {
    return null;
  }
  const text = String(value).trim();
  return text === '' ? null : text;
}

async function findCustomerById(
  connection: PoolClient | Queryable,
  customerId: number
): Promise<OrderCustomer | null> {
  const { rows } = await db(connection).query(
    `SELECT customer_id, email FROM customer WHERE customer_id = $1`,
    [customerId]
  );
  if (!rows[0]) {
    return null;
  }
  return {
    customerId: rows[0].customer_id,
    email: normalizeCustomerEmail(rows[0].email) as string
  };
}

async function findCustomerByEmail(
  connection: PoolClient | Queryable,
  email: string
): Promise<OrderCustomer | null> {
  const { rows } = await db(connection).query(
    `SELECT customer_id FROM customer WHERE lower(btrim(email)) = $1
     ORDER BY customer_id LIMIT 1`,
    [email]
  );
  return rows[0] ? { customerId: rows[0].customer_id, email } : null;
}

/**
 * Creates a customer for an email nobody used yet. A concurrent order for the
 * same new email may insert it first (unique email): then that one is used.
 */
async function createSilentCustomer(
  connection: PoolClient | Queryable,
  email: string,
  fullName: string | null
): Promise<OrderCustomer> {
  const password = hashPassword(randomBytes(32).toString('hex'));
  const { rows } = await db(connection).query(
    `INSERT INTO customer (email, password, full_name, status, group_id)
     VALUES ($1, $2, $3, 1, 1)
     ON CONFLICT (email) DO NOTHING
     RETURNING customer_id`,
    [email, password, fullName]
  );
  if (rows[0]) {
    return { customerId: rows[0].customer_id, email };
  }
  const winner = await findCustomerByEmail(connection, email);
  if (!winner) {
    throw new Error(`Could not create a customer for ${email}`);
  }
  return winner;
}

/**
 * Saves the billing address to the customer's addresses. The same address
 * (full name, address, postcode, city, country) is reused and gets the new
 * phone number; another one is added. The first address becomes the default.
 */
async function saveCustomerAddress(
  connection: PoolClient | Queryable,
  customerId: number,
  address: OrderCustomerAddress
): Promise<void> {
  const country = clean(address.country);
  if (!country) {
    // customer_address.country is required; an address without one isn't kept.
    return;
  }
  const fullName = clean(address.full_name);
  const telephone = clean(address.telephone);
  const address1 = clean(address.address_1);
  const postcode = clean(address.postcode);
  const city = clean(address.city);

  const same = (column: string, param: string) =>
    `lower(btrim(coalesce(${column}, ''))) = lower(btrim(coalesce(${param}::text, '')))`;
  const { rows: existing } = await db(connection).query(
    `SELECT customer_address_id FROM customer_address
     WHERE customer_id = $1
       AND ${same('full_name', '$2')}
       AND ${same('address_1', '$3')}
       AND ${same('postcode', '$4')}
       AND ${same('city', '$5')}
       AND ${same('country', '$6')}
     ORDER BY customer_address_id
     LIMIT 1`,
    [customerId, fullName, address1, postcode, city, country]
  );

  let addressId: number;
  if (existing[0]) {
    addressId = existing[0].customer_address_id;
    await db(connection).query(
      `UPDATE customer_address SET telephone = $2, updated_at = CURRENT_TIMESTAMP
       WHERE customer_address_id = $1`,
      [addressId, telephone]
    );
  } else {
    const { rows } = await db(connection).query(
      `INSERT INTO customer_address
         (customer_id, full_name, telephone, address_1, address_2, postcode, city, province, country, is_default)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, false)
       RETURNING customer_address_id`,
      [
        customerId,
        fullName,
        telephone,
        address1,
        clean(address.address_2),
        postcode,
        city,
        clean(address.province),
        country
      ]
    );
    addressId = rows[0].customer_address_id;
  }

  await db(connection).query(
    `UPDATE customer_address SET is_default = true
     WHERE customer_address_id = $1
       AND NOT EXISTS (
         SELECT 1 FROM customer_address
         WHERE customer_id = $2 AND is_default = true
       )`,
    [addressId, customerId]
  );
}

/**
 * The customer an order belongs to, with the billing address saved to it.
 * Call it on the order's connection, inside its transaction.
 */
export async function resolveOrderCustomer(
  connection: PoolClient | Queryable,
  input: {
    customerId?: number | null;
    email?: string | null;
    address?: OrderCustomerAddress | null;
  }
): Promise<OrderCustomer> {
  const email = normalizeCustomerEmail(input.email);
  let customer: OrderCustomer | null = null;
  if (input.customerId) {
    customer = await findCustomerById(connection, Number(input.customerId));
  }
  if (!customer && email) {
    customer = await findCustomerByEmail(connection, email);
  }
  if (!customer && email) {
    customer = await createSilentCustomer(
      connection,
      email,
      clean(input.address?.full_name)
    );
  }
  if (!customer) {
    throw new Error('An order needs a customer: the cart has no customer and no email');
  }
  if (input.address) {
    await saveCustomerAddress(connection, customer.customerId, input.address);
  }
  return customer;
}
