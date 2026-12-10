import { pool, variantLabelSql } from '../../core.js';
import { fallbackYear, resolveCarePeriod, toDateString, type PeriodOption } from '../../lib/carePeriod.js';

// The camp year of a registration, the way the attests count it: the start
// year of its care period (lib/carePeriod.ts), else the last year in its
// variant's name (its options), else the year it was created.

export interface Queryable {
  query: (text: string, params?: unknown[]) => Promise<{ rows: any[]; rowCount?: number | null }>;
}

/** Dated period options of these registrations: variant (rank 1) and product (rank 2). */
export async function loadPeriodOptions(
  registrationIds: number[],
  db: Queryable = pool as any
): Promise<Map<number, PeriodOption[]>> {
  const byRegistration = new Map<number, PeriodOption[]>();
  if (registrationIds.length === 0) {
    return byRegistration;
  }
  const { rows } = await db.query(
    `SELECT r.registration_id, 1 AS source_rank, ao.option_text, ao.start_date, ao.end_date, ao.day_count
     FROM registration r
     JOIN variant_attribute_value vav ON vav.variant_id = r.product_variant_id
     JOIN attribute_option ao ON ao.attribute_option_id = vav.option_id
     WHERE r.registration_id = ANY($1) AND (ao.start_date IS NOT NULL OR ao.end_date IS NOT NULL)
     UNION ALL
     SELECT r.registration_id, 2, ao.option_text, ao.start_date, ao.end_date, ao.day_count
     FROM registration r
     JOIN product_attribute_value_index pav ON pav.product_id = r.registration_product_id
     JOIN attribute_option ao ON ao.attribute_option_id = pav.option_id
     WHERE r.registration_id = ANY($1) AND (ao.start_date IS NOT NULL OR ao.end_date IS NOT NULL)`,
    [registrationIds]
  );
  for (const o of rows) {
    const list = byRegistration.get(o.registration_id) ?? [];
    list.push({
      sourceRank: Number(o.source_rank) as 1 | 2,
      optionText: o.option_text,
      startDate: toDateString(o.start_date),
      endDate: toDateString(o.end_date),
      dayCount: o.day_count === null ? null : Number(o.day_count)
    });
    byRegistration.set(o.registration_id, list);
  }
  return byRegistration;
}

/** The camp year of one registration from its period options. */
export function campYearOf(
  registration: { variant_label?: string | null; created_at: string | Date },
  options: PeriodOption[]
): number {
  const resolved = resolveCarePeriod(options);
  return resolved.ok
    ? parseInt(resolved.period.startDate.slice(0, 4), 10)
    : fallbackYear(registration.variant_label, registration.created_at);
}

export interface RegistrationYear {
  registrationId: number;
  participantId: number;
  // the participant's customer
  participantCustomerId: number | null;
  // who ordered it (the order line's payer, else the order's customer)
  orderCustomerId: number | null;
  active: boolean;
  year: number;
}

/**
 * Camp years of registrations: all of them, or only these. Cancelled ones
 * are included, marked inactive.
 */
export async function registrationYears(
  db: Queryable = pool as any,
  registrationIds: number[] | null = null
): Promise<RegistrationYear[]> {
  const { rows } = await db.query(
    `SELECT r.registration_id, r.registration_participant_id, r.created_at, r.status,
            p.customer_id AS participant_customer_id,
            ${variantLabelSql('r.product_variant_id')} AS variant_label,
            (SELECT COALESCE(oir.customer_id, o.customer_id)
             FROM order_item_registration oir
             JOIN order_item oi ON oi.order_item_id = oir.order_item_id
             JOIN "order" o ON o.order_id = oi.order_item_order_id
             WHERE oir.registration_id = r.registration_id
             LIMIT 1) AS order_customer_id
     FROM registration r
     JOIN participant p ON p.participant_id = r.registration_participant_id
     LEFT JOIN product_variant pv ON pv.product_variant_id = r.product_variant_id
     ${registrationIds ? 'WHERE r.registration_id = ANY($1)' : ''}`,
    registrationIds ? [registrationIds] : []
  );
  const options = await loadPeriodOptions(
    rows.map((r) => r.registration_id),
    db
  );
  return rows.map((r) => ({
    registrationId: r.registration_id,
    participantId: r.registration_participant_id,
    participantCustomerId: r.participant_customer_id ?? null,
    orderCustomerId: r.order_customer_id ?? null,
    active: r.status === 'active',
    year: campYearOf(r, options.get(r.registration_id) ?? [])
  }));
}
