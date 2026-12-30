import { countries } from '../../../../lib/locale/countries.js';
import { pool } from '../../../../lib/postgres/connection.js';
import { formatDateText } from '../../../../lib/util/dateText.js';
import { getConfig } from '../../../../lib/util/getConfig.js';
import { getRegistrationsBaseQuery } from '../getRegistrationsBaseQuery.js';
import { memberPricesEnabled } from '../memberPricesSetting.js';
import { listParticipantFields, listRegistrationFields } from '../participantFields/fieldService.js';
import { loadRegistrationAnswers } from '../participantFields/registrationAnswers.js';
import { readParticipantAnswers } from '../participantFields/storage.js';
import { applyRegistrationFilters } from '../RegistrationCollection.js';
import {
  buildExportableColumns,
  columnHeadings,
  defaultColumnKeys,
  type ExportColumn,
  fieldCodeOf,
  registrationFieldCodeOf,
  RegistrationExportError,
  selectColumns,
  splitFullName
} from './columns.js';

// The registrations export (#228): the one seam the GraphQL layer and the
// admin's export dialog use. Two operations:
//
// - getExportableColumns: the groups and columns to offer (Registration,
//   Participant, Participant fields, Registration fields, Customer, Order), each with a stable key
//   and a heading, plus the columns ticked the first time.
// - getExportRows: for the grid's filters (keyword, name, product, variant,
//   as the registrations grid applies them, without pagination) or a list of
//   registration ids, and the chosen keys: the headings and one row per
//   active registration, columns in export order. A key that is not offered
//   (unknown, a sensitive field, a checkout field) is refused.
//
// Values: participant fields from the participant (dedicated column or the
// JSON store, ADR-0009), never the registration's copy; registration fields
// from the registration itself, never the order line's copy; customer columns from
// the participant's customer and its default address (phone number from that
// address); order columns from the order the registration came from
// (ADR-0010). Missing data gives an empty cell (null).

export { RegistrationExportError } from './columns.js';
export type { ExportColumn, ExportGroup } from './columns.js';

export type ExportCell = string | number | null;

export interface ExportableColumns {
  columns: ExportColumn[];
  defaultKeys: string[];
}

export interface ExportRowsRequest {
  keys: string[];
  // The registrations grid's filters (FilterInput); used when no ids are given
  filters?: { key: string; operation: string; value: string }[] | null;
  // Only these registrations (the ticked rows); overrides the filters
  registrationIds?: number[] | null;
}

export interface ExportRows {
  columns: ExportColumn[];
  headings: string[];
  rows: ExportCell[][];
}

interface Queryable {
  query: (sql: string, params?: unknown[]) => Promise<{ rows: any[] }>;
}

function db(connection: unknown): Queryable {
  return connection as Queryable;
}

/** The columns to offer, in export order, and the ones ticked the first time. */
export async function getExportableColumns(connection: unknown = pool): Promise<ExportableColumns> {
  const memberPricesOn = await memberPricesEnabled();
  const columns = buildExportableColumns(
    await listParticipantFields(connection),
    memberPricesOn,
    await listRegistrationFields(connection)
  );
  return { columns, defaultKeys: defaultColumnKeys(memberPricesOn) };
}

interface RegistrationRow {
  registration_id: number;
  registration_participant_id: number | null;
  product_variant_id: number | null;
  name: string | null;
  // The variant's name (its options); null when it has none
  variant_label: string | null;
  variant_sku: string | null;
}

async function loadRegistrations(connection: unknown, request: ExportRowsRequest): Promise<RegistrationRow[]> {
  const query = getRegistrationsBaseQuery();
  // Cancelled registrations don't hold a place (GLOSSARY): never exported.
  query.andWhere('registration.status', '=', 'active');
  if (Array.isArray(request.registrationIds)) {
    const ids = request.registrationIds.map(Number).filter((id) => Number.isInteger(id));
    if (ids.length === 0) {
      return [];
    }
    query.andWhere('registration.registration_id', 'IN', ids);
  } else {
    await applyRegistrationFilters(query, request.filters ?? [], true, { paginate: false });
  }
  // As the grid shows them
  query.orderBy('registration.registration_id', 'DESC');
  return (await query.execute(connection as any)) as RegistrationRow[];
}

async function loadParticipants(connection: unknown, ids: number[]): Promise<Map<number, Record<string, any>>> {
  const { rows } = await db(connection).query(`SELECT * FROM participant WHERE participant_id = ANY($1::int[])`, [
    ids
  ]);
  return new Map(rows.map((row) => [Number(row.participant_id), row]));
}

interface CustomerRow {
  participant_id: number;
  email: string | null;
  full_name: string | null;
  telephone: string | null;
  address_1: string | null;
  address_2: string | null;
  postcode: string | null;
  city: string | null;
  country: string | null;
}

// The participant's customer (its account, or the account with the guest
// email it was registered with, #216) and that customer's default address
// (else its first one, as the admin order wizard reads the phone number).
async function loadCustomers(connection: unknown, ids: number[]): Promise<Map<number, CustomerRow>> {
  const { rows } = await db(connection).query(
    `SELECT p.participant_id,
            COALESCE(c.email, p.customer_email) AS email,
            c.full_name,
            a.telephone, a.address_1, a.address_2, a.postcode, a.city, a.country
     FROM participant p
     LEFT JOIN LATERAL (
       SELECT cu.customer_id, cu.email, cu.full_name
       FROM customer cu
       WHERE cu.customer_id = p.customer_id
          OR (p.customer_id IS NULL AND p.customer_email IS NOT NULL
              AND lower(btrim(cu.email)) = lower(btrim(p.customer_email)))
       ORDER BY cu.customer_id
       LIMIT 1
     ) c ON TRUE
     LEFT JOIN LATERAL (
       SELECT ca.telephone, ca.address_1, ca.address_2, ca.postcode, ca.city, ca.country
       FROM customer_address ca
       WHERE ca.customer_id = c.customer_id
       ORDER BY ca.is_default DESC NULLS LAST, ca.customer_address_id
       LIMIT 1
     ) a ON TRUE
     WHERE p.participant_id = ANY($1::int[])
       AND (c.customer_id IS NOT NULL OR p.customer_email IS NOT NULL)`,
    [ids]
  );
  return new Map(rows.map((row) => [Number(row.participant_id), row as CustomerRow]));
}

interface OrderRow {
  registration_id: number;
  order_number: string | number | null;
  payment_status: string | null;
  final_price_incl_tax: string | number | null;
}

// The order a registration came from (order_item_registration, ADR-0010)
async function loadOrders(connection: unknown, ids: number[]): Promise<Map<number, OrderRow>> {
  const { rows } = await db(connection).query(
    `SELECT DISTINCT ON (oir.registration_id)
            oir.registration_id, o.order_number, o.payment_status, oi.final_price_incl_tax
     FROM order_item_registration oir
     JOIN order_item oi ON oi.order_item_id = oir.order_item_id
     JOIN "order" o ON o.order_id = oi.order_item_order_id
     WHERE oir.registration_id = ANY($1::int[])
     ORDER BY oir.registration_id, oir.order_item_id DESC`,
    [ids]
  );
  return new Map(rows.map((row) => [Number(row.registration_id), row as OrderRow]));
}

function text(value: unknown): string | null {
  if (value === null || value === undefined) {
    return null;
  }
  const trimmed = String(value).trim();
  return trimmed === '' ? null : trimmed;
}

function answerCell(value: string | undefined, type: string | undefined): string | null {
  if (value === undefined) {
    return null;
  }
  return type === 'date' ? formatDateText(value) : value;
}

function amount(value: unknown): number | null {
  if (value === null || value === undefined || value === '') {
    return null;
  }
  const n = typeof value === 'number' ? value : parseFloat(String(value));
  return Number.isNaN(n) ? null : n;
}

function countryName(code: string | null): string | null {
  if (!code) {
    return null;
  }
  return countries.find((country) => country.code === code.toUpperCase())?.name ?? code;
}

function paymentStatusName(code: string | null): string | null {
  if (!code) {
    return null;
  }
  const statuses = getConfig('oms.order.paymentStatus', {}) as Record<string, { name?: string }>;
  return statuses[code]?.name ?? code;
}

function street(customer: CustomerRow): string | null {
  return text([customer.address_1, customer.address_2].map(text).filter(Boolean).join(', '));
}

function unique(values: (number | null | undefined)[]): number[] {
  return [...new Set(values.filter((v): v is number => v !== null && v !== undefined).map(Number))];
}

/**
 * The headings and one row per active registration for the chosen columns,
 * in export order. Throws RegistrationExportError for a key that is not
 * offered or when no column is chosen.
 */
export async function getExportRows(connection: unknown, request: ExportRowsRequest): Promise<ExportRows> {
  const fields = await listParticipantFields(connection);
  const registrationFields = await listRegistrationFields(connection);
  const columns = selectColumns(
    buildExportableColumns(fields, await memberPricesEnabled(), registrationFields),
    request.keys
  );
  const registrations = await loadRegistrations(connection, request);
  const result = { columns, headings: columnHeadings(columns) };
  if (registrations.length === 0) {
    return { ...result, rows: [] };
  }

  const groups = new Set(columns.map((column) => column.group));
  const keys = new Set(columns.map((column) => column.key));
  const participantIds = unique(registrations.map((r) => r.registration_participant_id));
  const registrationIds = registrations.map((r) => Number(r.registration_id));

  const participants =
    groups.has('participant') || groups.has('participant_fields')
      ? await loadParticipants(connection, participantIds)
      : new Map<number, Record<string, any>>();
  const customers = groups.has('customer')
    ? await loadCustomers(connection, participantIds)
    : new Map<number, CustomerRow>();
  const orders = groups.has('order') ? await loadOrders(connection, registrationIds) : new Map<number, OrderRow>();
  const registrationAnswers = groups.has('registration_fields')
    ? await loadRegistrationAnswers(connection, registrationIds, registrationFields)
    : new Map<number, Record<string, string>>();
  const registrationFieldByCode = new Map(registrationFields.map((field) => [field.code, field]));
  const fieldByCode = new Map(fields.map((field) => [field.code, field]));
  const chosenFields = columns
    .map((column) => fieldCodeOf(column.key))
    .filter((code): code is string => code !== null)
    .map((code) => fieldByCode.get(code)!)
    .filter(Boolean);

  const rows = registrations.map((registration) => {
    const participant = participants.get(Number(registration.registration_participant_id));
    const answers = participant ? readParticipantAnswers(participant, chosenFields) : {};
    const customer = customers.get(Number(registration.registration_participant_id));
    const customerName = splitFullName(customer?.full_name);
    const order = orders.get(Number(registration.registration_id));

    return columns.map((column): ExportCell => {
      const code = fieldCodeOf(column.key);
      if (code !== null) {
        return answerCell(answers[code], fieldByCode.get(code)?.type);
      }
      const registrationCode = registrationFieldCodeOf(column.key);
      if (registrationCode !== null) {
        return answerCell(
          registrationAnswers.get(Number(registration.registration_id))?.[registrationCode],
          registrationFieldByCode.get(registrationCode)?.type
        );
      }
      switch (column.key) {
        case 'registration.id':
          return Number(registration.registration_id);
        case 'registration.product':
          return text(registration.name);
        case 'registration.variant':
          // A variant without options has no name: the admin shows its sku
          return registration.product_variant_id
            ? text(registration.variant_label ?? registration.variant_sku)
            : null;
        case 'participant.first_name':
          return text(participant?.first_name);
        case 'participant.last_name':
          return text(participant?.last_name);
        case 'customer.first_name':
          return customer ? text(customerName.firstName) : null;
        case 'customer.last_name':
          return customer ? text(customerName.lastName) : null;
        case 'customer.email':
          return text(customer?.email);
        case 'customer.phone':
          return text(customer?.telephone);
        case 'customer.street':
          return customer ? street(customer) : null;
        case 'customer.postcode':
          return text(customer?.postcode);
        case 'customer.city':
          return text(customer?.city);
        case 'customer.country':
          return countryName(text(customer?.country));
        case 'order.number':
          return text(order?.order_number);
        case 'order.line_price':
          return amount(order?.final_price_incl_tax);
        case 'order.payment_status':
          return paymentStatusName(text(order?.payment_status));
        default:
          // Every offered key is handled above
          throw new RegistrationExportError(`The column ${column.key} can't be exported`);
      }
    });
  });

  return { ...result, rows };
}
