import { randomUUID } from 'crypto';
import type { PoolClient } from '@evershop/postgres-query-builder';
import { hashPassword } from '../../../../lib/util/passwordHelper.js';
import {
  linkParticipantToCustomer,
  normalizeCustomerEmail
} from '../participant/customerParticipant.js';
import { AdminRegistrationOrderError } from './errors.js';

// The customer of an admin order (ADR-0007, ADR-0010). A participant belongs
// to one customer: the participant's own customer is used and can't be
// swapped for another one. A participant without a customer gets the one the
// organiser picks or creates.
//
// NOTE (#222): checkout's "find or create the customer of an order" is built
// separately. The admin deliberately differs from it: an existing email is
// never reused silently, the organiser must select that customer. Creating a
// customer here is kept in this file so the two can be brought together.

export interface NewCustomerDetails {
  firstName: string;
  lastName: string;
  email: string;
  phone?: string | null;
  address?: {
    address1?: string | null;
    address2?: string | null;
    postcode?: string | null;
    city?: string | null;
    province?: string | null;
    country?: string | null;
  } | null;
}

export type CustomerChoice =
  | { type: 'participant' }
  | { type: 'existing'; customerId: number }
  | ({ type: 'new' } & NewCustomerDetails);

export interface OrderCustomer {
  customerId: number;
  email: string;
  fullName: string | null;
  groupId: number | null;
  created: boolean;
}

interface CustomerRow {
  customer_id: number;
  email: string;
  full_name: string | null;
  group_id: number | null;
}

async function loadCustomer(connection: PoolClient, customerId: number): Promise<CustomerRow | null> {
  const { rows } = await connection.query(
    `SELECT customer_id, email, full_name, group_id FROM customer WHERE customer_id = $1`,
    [customerId]
  );
  return rows[0] ?? null;
}

/** The customer with this email (trimmed, case-insensitive), or null */
export async function findCustomerByEmail(
  connection: PoolClient | { query: PoolClient['query'] },
  email: string
): Promise<CustomerRow | null> {
  const normalized = normalizeCustomerEmail(email);
  if (!normalized) {
    return null;
  }
  const { rows } = await (connection as PoolClient).query(
    `SELECT customer_id, email, full_name, group_id FROM customer
     WHERE lower(btrim(email)) = $1 ORDER BY customer_id LIMIT 1`,
    [normalized]
  );
  return rows[0] ?? null;
}

/**
 * The participant's own customer: its customer_id, or else the customer with
 * the participant's (guest) email. Null when it has none.
 */
export async function participantCustomerOf(
  connection: PoolClient,
  participant: { customer_id?: number | null; customer_email?: string | null }
): Promise<CustomerRow | null> {
  if (participant.customer_id) {
    return loadCustomer(connection, Number(participant.customer_id));
  }
  if (participant.customer_email) {
    return findCustomerByEmail(connection, participant.customer_email);
  }
  return null;
}

function emailTaken(customer: CustomerRow): AdminRegistrationOrderError {
  return new AdminRegistrationOrderError(
    'EMAIL_TAKEN',
    `The email ${customer.email} already belongs to a customer (${customer.full_name || customer.email}). Select that customer instead.`,
    {
      customer: {
        customerId: customer.customer_id,
        fullName: customer.full_name,
        email: customer.email
      }
    }
  );
}

function text(value: unknown): string | null {
  if (value === undefined || value === null) return null;
  const t = String(value).trim();
  return t === '' ? null : t;
}

/**
 * Creates a customer with only a name and an email: a random password nobody
 * knows (the customer sets one through "forgot password"), no welcome email.
 * An email that already has a customer is refused.
 */
async function createCustomer(
  connection: PoolClient,
  details: NewCustomerDetails
): Promise<CustomerRow> {
  const firstName = text(details.firstName);
  const lastName = text(details.lastName);
  const email = normalizeCustomerEmail(details.email);
  if (!firstName || !lastName || !email) {
    throw new AdminRegistrationOrderError(
      'INVALID_INPUT',
      'A new customer needs a first name, a last name and an email'
    );
  }
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    throw new AdminRegistrationOrderError('INVALID_INPUT', 'The email is not valid');
  }
  const existing = await findCustomerByEmail(connection, email);
  if (existing) {
    throw emailTaken(existing);
  }
  try {
    const { rows } = await connection.query(
      `INSERT INTO customer (email, password, full_name, status, group_id)
       VALUES ($1, $2, $3, 1, 1)
       RETURNING customer_id, email, full_name, group_id`,
      [email, hashPassword(randomUUID()), `${firstName} ${lastName}`]
    );
    return rows[0];
  } catch (e: any) {
    // Unique email: created at the same moment by someone else
    if (e?.code === '23505') {
      throw new AdminRegistrationOrderError(
        'EMAIL_TAKEN',
        `The email ${email} already belongs to a customer. Select that customer instead.`,
        { customer: null }
      );
    }
    throw e;
  }
}

/**
 * Gives the customer a phone number (and the address, when given) when it has
 * none yet; an existing phone number is never overwritten.
 */
async function addPhoneAndAddress(
  connection: PoolClient,
  customer: CustomerRow,
  phone: string | null,
  address: NewCustomerDetails['address']
): Promise<void> {
  const hasAddress =
    !!address &&
    [address.address1, address.postcode, address.city].some((v) => text(v) !== null);
  if (!phone && !hasAddress) {
    return;
  }
  const { rows } = await connection.query(
    `SELECT customer_address_id, telephone FROM customer_address
     WHERE customer_id = $1 ORDER BY is_default DESC NULLS LAST, customer_address_id`,
    [customer.customer_id]
  );
  if (!hasAddress && rows.some((r: any) => text(r.telephone) !== null)) {
    return;
  }
  if (!hasAddress && rows.length > 0) {
    await connection.query(
      `UPDATE customer_address SET telephone = $2 WHERE customer_address_id = $1`,
      [rows[0].customer_address_id, phone]
    );
    return;
  }
  await connection.query(
    `INSERT INTO customer_address
       (customer_id, full_name, telephone, address_1, address_2, postcode, city, province, country, is_default)
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10)`,
    [
      customer.customer_id,
      customer.full_name,
      phone,
      text(address?.address1),
      text(address?.address2),
      text(address?.postcode),
      text(address?.city),
      text(address?.province),
      text(address?.country) ?? '',
      rows.length === 0
    ]
  );
}

/**
 * Resolves the customer of an admin order and makes it the participant's
 * customer when the participant had none.
 */
export async function resolveOrderCustomer(
  connection: PoolClient,
  participant: {
    participant_id: number;
    customer_id?: number | null;
    customer_email?: string | null;
  },
  choice: CustomerChoice | null | undefined,
  phone?: string | null
): Promise<OrderCustomer> {
  const own = await participantCustomerOf(connection, participant);
  const requested = choice ?? { type: 'participant' as const };
  let customer: CustomerRow;
  let created = false;

  if (own) {
    if (requested.type === 'existing' && Number(requested.customerId) !== own.customer_id) {
      throw new AdminRegistrationOrderError(
        'CUSTOMER_CONFLICT',
        'This participant already belongs to another customer. To register the child for this customer, create a participant with the same name under that customer.',
        { customerId: own.customer_id }
      );
    }
    if (requested.type === 'new') {
      throw new AdminRegistrationOrderError(
        'CUSTOMER_CONFLICT',
        'This participant already belongs to a customer.',
        { customerId: own.customer_id }
      );
    }
    customer = own;
  } else if (requested.type === 'existing') {
    const existing = await loadCustomer(connection, Number(requested.customerId));
    if (!existing) {
      throw new AdminRegistrationOrderError('NOT_FOUND', 'Customer not found');
    }
    customer = existing;
  } else if (requested.type === 'new') {
    customer = await createCustomer(connection, requested);
    created = true;
  } else {
    throw new AdminRegistrationOrderError(
      'CUSTOMER_REQUIRED',
      'This participant has no customer yet: select or create one'
    );
  }

  await linkParticipantToCustomer(connection, participant.participant_id, {
    customerId: customer.customer_id,
    email: normalizeCustomerEmail(customer.email)
  });

  const newDetails = requested.type === 'new' ? requested : null;
  await addPhoneAndAddress(
    connection,
    customer,
    text(phone) ?? text(newDetails?.phone),
    newDetails?.address ?? null
  );

  return {
    customerId: customer.customer_id,
    email: customer.email,
    fullName: customer.full_name,
    groupId: customer.group_id,
    created
  };
}
