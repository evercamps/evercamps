import type { PoolClient } from '@evershop/postgres-query-builder';

// A participant belongs to one customer (GLOSSARY: Customer, Participant).
// A customer is one email address, compared trimmed and case-insensitively,
// with or without an account; a guest using an account's email is that
// account's customer. Within the customer, first + last name (trimmed,
// whitespace collapsed, case-insensitive) decide the participant. Nothing
// else does (#216).

export interface ParticipantCustomer {
  customerId: number | null;
  email: string | null;
}

interface Queryable {
  query: (sql: string, params?: unknown[]) => Promise<{ rows: any[] }>;
}

function db(connection: PoolClient | Queryable): Queryable {
  return connection as unknown as Queryable;
}

/** The email as it is stored on participant.customer_email, or null. */
export function normalizeCustomerEmail(email: unknown): string | null {
  if (typeof email !== 'string') {
    return null;
  }
  const normalized = email.trim().toLowerCase();
  return normalized === '' ? null : normalized;
}

// SQL for a name compared the way participants are matched.
export function participantNameSql(expression: string): string {
  return `lower(regexp_replace(btrim(${expression}), '\s+', ' ', 'g'))`;
}

/**
 * Completes a customer from what is known: the account's email when only the
 * id is given, the account with that email when only the email is given.
 */
export async function resolveParticipantCustomer(
  connection: PoolClient | Queryable,
  customer: { customerId?: number | null; email?: string | null }
): Promise<ParticipantCustomer> {
  let customerId = customer.customerId ? Number(customer.customerId) : null;
  let email = normalizeCustomerEmail(customer.email);
  if (customerId && !email) {
    const { rows } = await db(connection).query(
      `SELECT email FROM customer WHERE customer_id = $1`,
      [customerId]
    );
    email = normalizeCustomerEmail(rows[0]?.email);
  } else if (!customerId && email) {
    const { rows } = await db(connection).query(
      `SELECT customer_id FROM customer WHERE lower(btrim(email)) = $1
       ORDER BY customer_id LIMIT 1`,
      [email]
    );
    customerId = rows[0]?.customer_id ?? null;
  }
  return { customerId, email };
}

/**
 * The customer's participant with this name, or null. A customer without id
 * and email (e.g. created in the admin without a customer) only matches
 * participants that have no customer either.
 */
export async function findCustomerParticipant(
  connection: PoolClient | Queryable,
  customer: ParticipantCustomer,
  firstName: string,
  lastName: string
): Promise<number | null> {
  const { rows } = await db(connection).query(
    `SELECT p.participant_id
     FROM participant p
     WHERE ${participantNameSql('p.first_name')} = ${participantNameSql('$1::text')}
       AND ${participantNameSql('p.last_name')} = ${participantNameSql('$2::text')}
       AND (
         ($3::int IS NOT NULL AND p.customer_id = $3::int)
         OR ($4::text IS NOT NULL AND p.customer_email = $4::text)
         OR ($3::int IS NULL AND $4::text IS NULL
             AND p.customer_id IS NULL AND p.customer_email IS NULL)
       )
     ORDER BY p.participant_id
     LIMIT 1`,
    [firstName, lastName, customer.customerId, customer.email]
  );
  return rows[0]?.participant_id ?? null;
}

/**
 * Links an existing participant to the customer where it isn't linked yet
 * (customer_id / customer_email still empty). Never moves a participant to
 * another customer.
 */
export async function linkParticipantToCustomer(
  connection: PoolClient | Queryable,
  participantId: number,
  customer: ParticipantCustomer
): Promise<void> {
  if (customer.customerId) {
    await db(connection).query(
      `UPDATE participant SET customer_id = $2 WHERE participant_id = $1 AND customer_id IS NULL`,
      [participantId, customer.customerId]
    );
  }
  if (customer.email) {
    await db(connection).query(
      `UPDATE participant SET customer_email = $2 WHERE participant_id = $1 AND customer_email IS NULL`,
      [participantId, customer.email]
    );
  }
}
