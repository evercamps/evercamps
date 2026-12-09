import { keepFromYear, lastLockedYear } from '../../lib/yearLock.js';
import { writeAuditEntry } from '../fiscalAuditLog.js';
import { type Queryable, registrationYears } from './campYears.js';

// Clearing national numbers (#251, ADR-0012). Run weekly by the cron job,
// inside one transaction, and safe to run again: what was cleared stays
// cleared and a cleared year is not touched twice.
//
// - Every closed income year (locked: from 1 January of Y+2) is cleared
//   once: the numbers on its payer rows and attest snapshots, and its stored
//   Belcotax XML. Recorded in fiscal_attest_year_clearing.
// - A participant's number is cleared unless they have a registration for a
//   camp in the previous year or later; a customer's unless they ordered one
//   or own such a participant. Each clearing is in the audit log.
// - A cart not touched since the start of the previous year loses its
//   payer's number.

export interface YearClearing {
  year: number;
  payerRows: number;
  fiches: number;
  batches: number;
}

export interface ClearingResult {
  years: YearClearing[];
  participants: number;
  customers: number;
  carts: number;
}

const SYSTEM = { actor: 'system' } as const;

async function yearsToClear(db: Queryable, lastLocked: number, registrationYearsById: Map<number, number>) {
  const { rows } = await db.query(
    `SELECT DISTINCT income_year AS year FROM fiscal_attest WHERE income_year <= $1
     UNION
     SELECT DISTINCT income_year FROM fiscal_attest_batch WHERE income_year <= $1`,
    [lastLocked]
  );
  const years = new Set<number>(rows.map((r) => Number(r.year)));
  const { rows: payerRows } = await db.query(
    `SELECT DISTINCT registration_id FROM fiscal_attest_payer WHERE national_number IS NOT NULL`
  );
  for (const row of payerRows) {
    const year = registrationYearsById.get(row.registration_id);
    if (year !== undefined && year <= lastLocked) {
      years.add(year);
    }
  }
  const { rows: cleared } = await db.query(`SELECT income_year FROM fiscal_attest_year_clearing`);
  for (const row of cleared) {
    years.delete(Number(row.income_year));
  }
  return [...years].sort((a, b) => a - b);
}

async function clearYear(db: Queryable, year: number, registrationIds: number[]): Promise<YearClearing> {
  const payers = await db.query(
    `UPDATE fiscal_attest_payer SET national_number = NULL
     WHERE registration_id = ANY($1) AND national_number IS NOT NULL`,
    [registrationIds]
  );
  // A cleared number in a snapshot is null, like one that was never known.
  const fiches = await db.query(
    `UPDATE fiscal_attest
     SET data = jsonb_set(jsonb_set(data, '{child,nationalNumber}', 'null'::jsonb), '{payer,nationalNumber}', 'null'::jsonb)
     WHERE income_year = $1
       AND (data #>> '{child,nationalNumber}' IS NOT NULL OR data #>> '{payer,nationalNumber}' IS NOT NULL)`,
    [year]
  );
  const batches = await db.query(
    `UPDATE fiscal_attest_batch SET xml_file = NULL WHERE income_year = $1 AND xml_file IS NOT NULL`,
    [year]
  );
  const result: YearClearing = {
    year,
    payerRows: payers.rowCount ?? 0,
    fiches: fiches.rowCount ?? 0,
    batches: batches.rowCount ?? 0
  };
  await db.query(
    `INSERT INTO fiscal_attest_year_clearing (income_year, payer_rows, fiches, batches) VALUES ($1, $2, $3, $4)`,
    [year, result.payerRows, result.fiches, result.batches]
  );
  await writeAuditEntry(
    SYSTEM,
    {
      action: 'automatic_clearing',
      details: { year, payerRows: result.payerRows, fiches: result.fiches, batches: result.batches }
    },
    db
  );
  return result;
}

export async function clearNationalNumbers(db: Queryable, now: Date = new Date()): Promise<ClearingResult> {
  const lastLocked = lastLockedYear(now);
  const keepFrom = keepFromYear(now);
  const registrations = await registrationYears(db);
  const yearById = new Map(registrations.map((r) => [r.registrationId, r.year]));

  // 1. Closed income years, once each.
  const years: YearClearing[] = [];
  for (const year of await yearsToClear(db, lastLocked, yearById)) {
    const ids = registrations.filter((r) => r.year === year).map((r) => r.registrationId);
    years.push(await clearYear(db, year, ids));
  }

  // 2. Participants and customers without a camp in keepFrom or later.
  const recent = registrations.filter((r) => r.active && r.year >= keepFrom);
  const keepParticipants = [...new Set(recent.map((r) => r.participantId))];
  const keepCustomers = [
    ...new Set(
      recent.flatMap((r) => [r.orderCustomerId, r.participantCustomerId]).filter((id): id is number => !!id)
    )
  ];
  const participants = await db.query(
    `UPDATE participant SET national_number = NULL
     WHERE national_number IS NOT NULL AND NOT (participant_id = ANY($1::int[]))
     RETURNING participant_id`,
    [keepParticipants]
  );
  for (const row of participants.rows) {
    await writeAuditEntry(
      SYSTEM,
      { action: 'automatic_clearing', participantId: row.participant_id, details: { keepFromYear: keepFrom } },
      db
    );
  }
  const customers = await db.query(
    `UPDATE customer SET national_number = NULL
     WHERE national_number IS NOT NULL AND NOT (customer_id = ANY($1::int[]))
     RETURNING customer_id`,
    [keepCustomers]
  );
  for (const row of customers.rows) {
    await writeAuditEntry(
      SYSTEM,
      { action: 'automatic_clearing', customerId: row.customer_id, details: { keepFromYear: keepFrom } },
      db
    );
  }

  // 3. Carts left since before keepFrom (Brussels time).
  const carts = await db.query(
    `UPDATE cart SET payer_national_number = NULL
     WHERE payer_national_number IS NOT NULL
       AND updated_at < (make_date($1, 1, 1)::timestamp AT TIME ZONE 'Europe/Brussels')`,
    [keepFrom]
  );

  return {
    years,
    participants: participants.rows.length,
    customers: customers.rows.length,
    carts: carts.rowCount ?? 0
  };
}

export interface YearClearingSummary {
  clearedAt: string;
  payerRows: number;
  fiches: number;
  batches: number;
}

/** When and what was cleared of this income year, or null when it wasn't yet. */
export async function yearClearing(db: Queryable, year: number): Promise<YearClearingSummary | null> {
  const { rows } = await db.query(`SELECT * FROM fiscal_attest_year_clearing WHERE income_year = $1`, [year]);
  if (!rows[0]) {
    return null;
  }
  const row = rows[0];
  return {
    clearedAt: row.cleared_at instanceof Date ? row.cleared_at.toISOString() : String(row.cleared_at),
    payerRows: Number(row.payer_rows),
    fiches: Number(row.fiches),
    batches: Number(row.batches)
  };
}
