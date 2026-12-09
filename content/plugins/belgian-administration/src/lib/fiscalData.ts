// The "Fiscal data" permission (#250, ADR-0012): only the admin users on a
// list may produce full national numbers (Belcotax XML, attest PDFs) and read
// the audit log. The list is a plugin setting of admin user uuids. No core
// imports here, so it can be unit tested.

export const FISCAL_DATA_SETTING = 'fiscalAttestFiscalDataAdmins';

export interface AdminUserRef {
  uuid: string;
  active: boolean;
}

/** The stored list (a JSON array of uuids, or its text) as unique uuids. */
export function parseFiscalDataList(raw: unknown): string[] {
  let value = raw;
  if (typeof value === 'string') {
    if (value.trim() === '') {
      return [];
    }
    try {
      value = JSON.parse(value);
    } catch {
      return [];
    }
  }
  if (!Array.isArray(value)) {
    return [];
  }
  return [...new Set(value.map((v) => String(v ?? '').trim()).filter((v) => v !== ''))];
}

/** The listed admin users that still count: existing and active. */
export function activeMembers(list: string[], admins: AdminUserRef[]): string[] {
  const active = new Set(admins.filter((a) => a.active).map((a) => a.uuid));
  return list.filter((uuid) => active.has(uuid));
}

/** Whether an admin user has Fiscal data. An empty list gives it to nobody. */
export function hasFiscalData(members: string[], userUuid: string | null | undefined): boolean {
  return !!userUuid && members.includes(userUuid);
}

/**
 * Whether an admin user may change the list: while nobody (active) is on
 * it, any admin user may add the first person; after that only members.
 */
export function mayChangeFiscalDataList(members: string[], userUuid: string | null | undefined): boolean {
  return members.length === 0 || hasFiscalData(members, userUuid);
}

export type FiscalDataListChange =
  | { ok: true; changed: false }
  | { ok: true; changed: true; list: string[]; added: string[]; removed: string[] }
  | { ok: false; message: string };

/**
 * Checks a posted list against the saved one. Unchanged is always fine (the
 * settings form may send it back). Otherwise the user must be allowed to
 * change it, every entry must be an admin user, and a list with active
 * members can't be left without one.
 */
export function checkFiscalDataListChange(input: {
  saved: string[];
  posted: unknown;
  admins: AdminUserRef[];
  userUuid: string | null | undefined;
}): FiscalDataListChange {
  const { saved, admins, userUuid } = input;
  const list = parseFiscalDataList(input.posted);
  const added = list.filter((uuid) => !saved.includes(uuid));
  const removed = saved.filter((uuid) => !list.includes(uuid));
  if (added.length === 0 && removed.length === 0) {
    return { ok: true, changed: false };
  }
  const members = activeMembers(saved, admins);
  if (!mayChangeFiscalDataList(members, userUuid)) {
    return { ok: false, message: 'Only admin users with Fiscal data can change who has it' };
  }
  const known = new Set(admins.map((a) => a.uuid));
  if (added.some((uuid) => !known.has(uuid))) {
    return { ok: false, message: 'Unknown admin user' };
  }
  if (members.length > 0 && activeMembers(list, admins).length === 0) {
    return { ok: false, message: 'At least one active admin user must keep Fiscal data' };
  }
  return { ok: true, changed: true, list, added, removed };
}

/**
 * What happened to a stored national number, from its digits before and
 * after a save: null when it stayed the same (or stayed empty).
 */
export function nationalNumberChange(
  before: string | null | undefined,
  after: string | null | undefined
): 'number_edited' | 'number_cleared' | null {
  const was = before || '';
  const now = after || '';
  if (was === now) {
    return null;
  }
  return now === '' ? 'number_cleared' : 'number_edited';
}
