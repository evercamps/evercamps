import type { Request } from 'express';
import { getSetting, pool } from '../core.js';
import { HttpError } from '../lib/apiHandler.js';
import {
  activeMembers,
  type AdminUserRef,
  FISCAL_DATA_SETTING,
  hasFiscalData,
  mayChangeFiscalDataList,
  parseFiscalDataList
} from '../lib/fiscalData.js';

// The "Fiscal data" permission and the audit log of national numbers (#250,
// ADR-0012). The log says who exported, downloaded, edited or cleared
// national numbers, when, and whose they were: never the number itself.
// Only admin and system actions are logged, never a parent's own.

export const AUDIT_ACTIONS = {
  belcotax_export: 'Belcotax export',
  xml_download: 'XML download',
  pdf_download: 'Attest PDF download',
  number_edited: 'National number edited',
  number_cleared: 'National number cleared',
  fiscal_data_changed: 'Fiscal data list changed',
  automatic_clearing: 'Automatic clearing'
} as const;

export type AuditAction = keyof typeof AUDIT_ACTIONS;

export type AuditActor = { actor: 'admin'; adminUserId: number } | { actor: 'system' };

export interface AuditEntry {
  action: AuditAction;
  customerId?: number | null;
  participantId?: number | null;
  // never a national number: ids, years, counts
  details?: Record<string, unknown>;
}

interface Queryable {
  query: (text: string, params?: unknown[]) => Promise<{ rows: any[] }>;
}

/**
 * Writes one audit row. Pass the connection of a transaction to log in it,
 * so the row goes away when the change is rolled back.
 */
export async function writeAuditEntry(
  actor: AuditActor,
  entry: AuditEntry,
  connection: Queryable = pool as any
): Promise<void> {
  await connection.query(
    `INSERT INTO fiscal_audit_log (actor, admin_user_id, action, customer_id, participant_id, details)
     VALUES ($1, $2, $3, $4, $5, $6)`,
    [
      actor.actor,
      actor.actor === 'admin' ? actor.adminUserId : null,
      entry.action,
      entry.customerId ?? null,
      entry.participantId ?? null,
      JSON.stringify(entry.details ?? {})
    ]
  );
}

/**
 * Removes the audit rows about these customers and participants. For
 * anonymisation (#229, ADR-0011), which clears the log together with the
 * personal data it is about.
 */
export async function deleteAuditEntriesFor(
  ids: { customerIds?: number[]; participantIds?: number[] },
  connection: Queryable = pool as any
): Promise<void> {
  await connection.query(
    `DELETE FROM fiscal_audit_log WHERE customer_id = ANY($1::int[]) OR participant_id = ANY($2::int[])`,
    [ids.customerIds ?? [], ids.participantIds ?? []]
  );
}

/** The admin user making a request (admin routes only). */
export function currentAdminUser(request: Request): { admin_user_id: number; uuid: string } | null {
  const user = (request as any).getCurrentUser?.() ?? (request as any).locals?.user;
  return user?.admin_user_id ? user : null;
}

/** The audit actor of an admin request. */
export function adminActor(request: Request): AuditActor {
  const user = currentAdminUser(request);
  if (!user) {
    throw new HttpError(401, 'Not logged in');
  }
  return { actor: 'admin', adminUserId: Number(user.admin_user_id) };
}

export interface FiscalDataAdmin {
  adminUserId: number;
  uuid: string;
  fullName: string;
  email: string;
  active: boolean;
}

export async function listAdminUsers(): Promise<FiscalDataAdmin[]> {
  const { rows } = await (pool as any).query(
    `SELECT admin_user_id, uuid::text AS uuid, full_name, email, status FROM admin_user ORDER BY full_name, email`
  );
  return rows.map((row: any) => ({
    adminUserId: Number(row.admin_user_id),
    uuid: row.uuid,
    fullName: row.full_name ?? '',
    email: row.email ?? '',
    active: !!row.status
  }));
}

export function adminRefs(admins: FiscalDataAdmin[]): AdminUserRef[] {
  return admins.map((a) => ({ uuid: a.uuid, active: a.active }));
}

export async function savedFiscalDataList(): Promise<string[]> {
  return parseFiscalDataList(await getSetting(FISCAL_DATA_SETTING, '[]'));
}

export interface FiscalDataAccess {
  hasFiscalData: boolean;
  mayChangeList: boolean;
  // nobody (active) has Fiscal data yet
  listEmpty: boolean;
  members: FiscalDataAdmin[];
  admins: FiscalDataAdmin[];
}

/** What an admin user may do with Fiscal data, and who has it. */
export async function fiscalDataAccess(userUuid: string | null | undefined): Promise<FiscalDataAccess> {
  const admins = await listAdminUsers();
  const saved = await savedFiscalDataList();
  const members = activeMembers(saved, adminRefs(admins));
  return {
    hasFiscalData: hasFiscalData(members, userUuid),
    mayChangeList: mayChangeFiscalDataList(members, userUuid),
    listEmpty: members.length === 0,
    // inactive ones stay listed (and can be removed), shown as inactive
    members: saved.map((uuid) => admins.find((a) => a.uuid === uuid)).filter((a): a is FiscalDataAdmin => !!a),
    admins
  };
}

/**
 * Refuses (403) an admin user without Fiscal data; answers the audit actor
 * otherwise.
 */
export async function requireFiscalData(request: Request): Promise<AuditActor> {
  const user = currentAdminUser(request);
  if (!user) {
    throw new HttpError(401, 'Not logged in');
  }
  const access = await fiscalDataAccess(user.uuid);
  if (!access.hasFiscalData) {
    throw new HttpError(
      403,
      access.listEmpty
        ? 'Nobody has Fiscal data yet. Add yourself in the fiscal attest settings.'
        : 'This needs the Fiscal data permission (see the fiscal attest settings)'
    );
  }
  return { actor: 'admin', adminUserId: Number(user.admin_user_id) };
}

export interface AuditLogRow {
  id: number;
  createdAt: string;
  actor: 'admin' | 'system';
  adminName: string | null;
  action: AuditAction;
  actionLabel: string;
  customerName: string | null;
  participantName: string | null;
  summary: string;
}

const VIA_LABELS: Record<string, string> = {
  customer: 'Customer page',
  participant: 'Participant page',
  order: 'Admin order',
  attest_payer: 'Attest payers'
};

/** One line about an audit row's details, for the audit log page. */
function summarise(action: string, d: Record<string, any>, names: Map<number, string>): string {
  const who = (ids: unknown) =>
    (Array.isArray(ids) ? ids : []).map((id) => names.get(Number(id)) ?? `#${id}`).join(', ');
  switch (action) {
    case 'belcotax_export':
      return `${d.year}, ${d.environment === 'production' ? 'production' : 'test file'}, ${d.ficheCount} fiche(s)`;
    case 'xml_download':
      return `${d.year}, batch ${String(d.batchUuid ?? '').slice(0, 8)}`;
    case 'pdf_download':
      return d.sequenceNumber
        ? `${d.year}, attest no. ${d.sequenceNumber}`
        : `All attests ${d.year} (${d.attestCount ?? 0})`;
    case 'number_edited':
    case 'number_cleared':
      return VIA_LABELS[d.via] ?? '';
    case 'fiscal_data_changed':
      return [d.added?.length ? `Added: ${who(d.added)}` : '', d.removed?.length ? `Removed: ${who(d.removed)}` : '']
        .filter(Boolean)
        .join('; ');
    case 'automatic_clearing':
      if (d.year !== undefined) {
        return `${d.year} closed: ${d.fiches ?? 0} attest(s), ${d.payerRows ?? 0} payer row(s), ${d.batches ?? 0} Belcotax file(s)`;
      }
      return d.keepFromYear !== undefined ? `No camp in ${d.keepFromYear} or later` : '';
    default:
      return '';
  }
}

export interface AuditLogPage {
  rows: AuditLogRow[];
  total: number;
  page: number;
  limit: number;
}

/** The audit log, newest first, optionally of one action and/or one year. */
export async function listAuditLog(filter: {
  action?: string | null;
  year?: number | null;
  page?: number | null;
  limit?: number;
}): Promise<AuditLogPage> {
  const limit = filter.limit ?? 50;
  const page = Math.max(1, Math.floor(Number(filter.page) || 1));
  const where: string[] = [];
  const params: unknown[] = [];
  if (filter.action && filter.action in AUDIT_ACTIONS) {
    params.push(filter.action);
    where.push(`l.action = $${params.length}`);
  }
  if (filter.year) {
    params.push(filter.year);
    where.push(`EXTRACT(YEAR FROM l.created_at) = $${params.length}`);
  }
  const whereSql = where.length ? `WHERE ${where.join(' AND ')}` : '';
  const { rows: count } = await (pool as any).query(
    `SELECT COUNT(*)::int AS total FROM fiscal_audit_log l ${whereSql}`,
    params
  );
  const names = new Map((await listAdminUsers()).map((a) => [a.adminUserId, a.fullName || a.email]));
  const { rows } = await (pool as any).query(
    `SELECT l.fiscal_audit_log_id, l.created_at, l.actor, l.action, l.details,
            a.full_name AS admin_name, a.email AS admin_email,
            c.full_name AS customer_name,
            TRIM(CONCAT(p.first_name, ' ', p.last_name)) AS participant_name
     FROM fiscal_audit_log l
     LEFT JOIN admin_user a ON a.admin_user_id = l.admin_user_id
     LEFT JOIN customer c ON c.customer_id = l.customer_id
     LEFT JOIN participant p ON p.participant_id = l.participant_id
     ${whereSql}
     ORDER BY l.created_at DESC, l.fiscal_audit_log_id DESC
     LIMIT ${limit} OFFSET ${(page - 1) * limit}`,
    params
  );
  return {
    rows: rows.map((row: any) => ({
      id: Number(row.fiscal_audit_log_id),
      createdAt: row.created_at instanceof Date ? row.created_at.toISOString() : String(row.created_at),
      actor: row.actor,
      adminName: row.actor === 'admin' ? row.admin_name || row.admin_email || null : null,
      action: row.action,
      actionLabel: AUDIT_ACTIONS[row.action as AuditAction] ?? row.action,
      customerName: row.customer_name || null,
      participantName: row.participant_name || null,
      summary: summarise(row.action, row.details ?? {}, names)
    })),
    total: count[0]?.total ?? 0,
    page,
    limit
  };
}
