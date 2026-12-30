import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from '@jest/globals';
import pg from 'pg';
import 'dotenv/config';
import migrateParticipantFields from '../../migration/Version-1.0.8.js';
import migrateRegistrationFields from '../../migration/Version-1.0.9.js';
import type { ParticipantFieldDefinition } from '../../services/participantFields/definitions.js';
import {
  createOrganiserField,
  deleteOrganiserField,
  eraseOrganiserFieldAnswers,
  fieldHasAnswers,
  loadOrganiserFields,
  updateOrganiserField
} from '../../services/participantFields/organiserFields.js';
import {
  loadRegistrationAnswers,
  writeRegistrationAnswers
} from '../../services/participantFields/registrationAnswers.js';
import {
  fillEmptyParticipantAnswers,
  readParticipantAnswers,
  writeParticipantAnswers
} from '../../services/participantFields/storage.js';

// Participant field storage and the organiser field rules (#225, ADR-0009).
// Runs against the Postgres in .env, inside one transaction that is always
// rolled back, so the database is never changed. (To keep registration
// copies simple, the foreign keys of cart_item_registration and
// order_item_registration are dropped inside that transaction; the rollback
// restores them.)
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

const definitions: ParticipantFieldDefinition[] = [
  { code: 'birth_date', label: 'Date of Birth', type: 'date', column: 'birth_date' },
  { code: 'membership_number', label: 'Membership', type: 'text', column: 'membership_number' },
  { code: 'allergies', label: 'Allergies', type: 'long_text' },
  { code: 'can_swim', label: 'Can swim', type: 'yes_no' }
];

let seq = 0;
async function createParticipant(values: Record<string, unknown> = {}): Promise<number> {
  seq += 1;
  const { rows } = await client.query(
    `INSERT INTO participant (first_name, last_name, customer_email, birth_date, membership_number, field_answers)
     VALUES ($1, 'Peeters', $2, $3, $4, $5::jsonb) RETURNING participant_id`,
    [
      `Emma${seq}`,
      `family-225-${Date.now()}-${seq}@example.test`,
      values.birth_date ?? null,
      values.membership_number ?? null,
      JSON.stringify(values.field_answers ?? {})
    ]
  );
  return rows[0].participant_id;
}

async function participantRow(id: number): Promise<Record<string, any>> {
  const { rows } = await client.query(`SELECT * FROM participant WHERE participant_id = $1`, [id]);
  return rows[0];
}

async function registrationCopy(table: 'cart_item_registration' | 'order_item_registration', extraData: unknown) {
  const parent = table === 'cart_item_registration' ? 'cart_item_id' : 'order_item_id';
  const { rows } = await client.query(
    `INSERT INTO ${table} (${parent}, first_name, last_name, extra_data)
     VALUES (-1, 'Emma', 'Peeters', $1::json) RETURNING ${table}_id AS id`,
    [JSON.stringify(extraData)]
  );
  return rows[0].id as number;
}

describeDb('participant field storage and organiser fields (#225)', () => {
  beforeAll(async () => {
    await client.query('BEGIN');
    await migrateParticipantFields(client);
    await migrateRegistrationFields(client);
    await client.query(`ALTER TABLE cart_item_registration DROP CONSTRAINT IF EXISTS fk_cart_item`);
    await client.query(`ALTER TABLE order_item_registration DROP CONSTRAINT IF EXISTS fk_order_item`);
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

  it('fills an empty column and an empty JSON key', async () => {
    const id = await createParticipant();
    await fillEmptyParticipantAnswers(
      client,
      id,
      { birth_date: '2016-04-01', allergies: 'Nuts', can_swim: 'yes' },
      definitions
    );
    const answers = readParticipantAnswers(await participantRow(id), definitions);
    expect(answers).toEqual({ birth_date: '2016-04-01', allergies: 'Nuts', can_swim: 'yes' });
  });

  it('never overwrites an existing column or JSON answer', async () => {
    const id = await createParticipant({
      membership_number: 'WWSV-1',
      field_answers: { allergies: 'Gluten' }
    });
    await fillEmptyParticipantAnswers(
      client,
      id,
      { membership_number: 'WWSV-2', allergies: 'Nuts', can_swim: 'no' },
      definitions
    );
    const row = await participantRow(id);
    expect(row.membership_number).toBe('WWSV-1');
    expect(row.field_answers).toEqual({ allergies: 'Gluten', can_swim: 'no' });
  });

  it('never fills identity or link columns', async () => {
    const id = await createParticipant();
    const before = await participantRow(id);
    await fillEmptyParticipantAnswers(
      client,
      id,
      { first_name: 'Other', last_name: 'Other', customer_id: '1', customer_email: 'x@example.test', uuid: 'x' },
      definitions
    );
    const after = await participantRow(id);
    expect(after.first_name).toBe(before.first_name);
    expect(after.last_name).toBe(before.last_name);
    expect(after.customer_id).toBe(before.customer_id);
    expect(after.customer_email).toBe(before.customer_email);
    expect(after.uuid).toBe(before.uuid);
    expect(after.field_answers).toEqual({});
  });

  it("writes the organiser's edits directly, and clears an answer with null", async () => {
    const id = await createParticipant({ membership_number: 'WWSV-1', field_answers: { allergies: 'Gluten' } });
    await writeParticipantAnswers(client, id, { membership_number: 'WWSV-9', allergies: null, can_swim: 'yes' }, definitions);
    const row = await participantRow(id);
    expect(row.membership_number).toBe('WWSV-9');
    expect(row.field_answers).toEqual({ can_swim: 'yes' });
  });

  it("refuses a type change and delete while a participant has an answer, and allows them after erase", async () => {
    const field = await createOrganiserField(client, { label: 'Favourite sport 225', type: 'text' }, []);
    await updateOrganiserField(client, field.code, { label: 'Favourite sport', type: 'long_text' });
    await createParticipant({ field_answers: { [field.code]: 'Surfing' } });

    expect(await fieldHasAnswers(client, field.code)).toBe(true);
    await expect(updateOrganiserField(client, field.code, { label: 'Sport', type: 'yes_no' })).rejects.toThrow(
      "type of this field can't change"
    );
    // The label can still change
    await updateOrganiserField(client, field.code, { label: 'Sport' });
    await expect(deleteOrganiserField(client, field.code)).rejects.toThrow("can't be deleted");

    await eraseOrganiserFieldAnswers(client, field.code);
    expect(await fieldHasAnswers(client, field.code)).toBe(false);
    await updateOrganiserField(client, field.code, { label: 'Sport', type: 'yes_no' });
    await deleteOrganiserField(client, field.code);
  });

  it('counts answers on registration copies (cart and order) and erases them there too', async () => {
    const field = await createOrganiserField(client, { label: 'Menu 225', type: 'choice', options: ['Veggie', 'Meat'] }, []);
    const cartCopy = await registrationCopy('cart_item_registration', { [field.code]: 'Veggie', birth_date: '2016-04-01' });
    expect(await fieldHasAnswers(client, field.code)).toBe(true);
    await expect(deleteOrganiserField(client, field.code)).rejects.toThrow("can't be deleted");

    const orderCopy = await registrationCopy('order_item_registration', { [field.code]: 'Meat' });
    await eraseOrganiserFieldAnswers(client, field.code);

    const { rows: cart } = await client.query(
      `SELECT extra_data FROM cart_item_registration WHERE cart_item_registration_id = $1`,
      [cartCopy]
    );
    expect(cart[0].extra_data).toEqual({ birth_date: '2016-04-01' });
    const { rows: order } = await client.query(
      `SELECT extra_data FROM order_item_registration WHERE order_item_registration_id = $1`,
      [orderCopy]
    );
    expect(order[0].extra_data).toEqual({});
    await deleteOrganiserField(client, field.code);
  });

  it('gives a new field a code made from its label that is not taken', async () => {
    const first = await createOrganiserField(client, { label: 'Can swim 225', type: 'yes_no' }, []);
    const second = await createOrganiserField(client, { label: 'Can swim 225', type: 'yes_no' }, []);
    expect(first.code).toBe('can_swim_225');
    expect(second.code).toBe('can_swim_225_2');
    const taken = await createOrganiserField(client, { label: 'Birth date', type: 'date' }, ['birth_date']);
    expect(taken.code).toBe('birth_date_2');
  });

  it('keeps registration fields apart, with codes unique across both kinds', async () => {
    const participantField = await createOrganiserField(client, { label: 'Remarks 225', type: 'long_text' }, []);
    const field = await createOrganiserField(client, { label: 'Remarks 225', type: 'long_text' }, [], 'registration');
    expect(field.code).toBe('remarks_225_2');
    const codes = async (subject: 'participant' | 'registration') =>
      (await loadOrganiserFields(client, subject)).map((f) => f.code);
    expect(await codes('participant')).toContain(participantField.code);
    expect(await codes('participant')).not.toContain(field.code);
    expect(await codes('registration')).toContain(field.code);
    expect(await codes('registration')).not.toContain(participantField.code);
  });

  it('edits, counts and erases the answers on a registration', async () => {
    const field = await createOrganiserField(client, { label: 'Pickup 225', type: 'text' }, [], 'registration');
    const other = await createOrganiserField(client, { label: 'Arrival 225', type: 'text' }, [], 'registration');
    const participantId = await createParticipant();
    const { rows: products } = await client.query(
      `INSERT INTO product (sku, price, type, status) VALUES ($1, 1, 'simple', TRUE) RETURNING product_id`,
      [`camp-225-${Date.now()}`]
    );
    const { rows } = await client.query(
      `INSERT INTO registration (registration_participant_id, registration_product_id) VALUES ($1, $2)
       RETURNING registration_id`,
      [participantId, products[0].product_id]
    );
    const id = rows[0].registration_id;
    const answers = async () => (await loadRegistrationAnswers(client, [id], [field, other])).get(id);

    expect(await answers()).toEqual({});
    await writeRegistrationAnswers(client, id, { [field.code]: 'By grandma', [other.code]: 'Late' });
    await writeRegistrationAnswers(client, id, { [other.code]: null });
    expect(await answers()).toEqual({ [field.code]: 'By grandma' });

    expect(await fieldHasAnswers(client, field.code)).toBe(true);
    await expect(deleteOrganiserField(client, field.code)).rejects.toThrow("can't be deleted");
    await eraseOrganiserFieldAnswers(client, field.code);
    expect(await answers()).toEqual({});
    await deleteOrganiserField(client, field.code);
  });
});
